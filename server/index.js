import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";

const app = express();

app.use(cors());

app.get("/", (req, res) => {
  res.send("Vector editor backend beží.");
});

const server = createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const rooms = new Map();

const USER_COLORS = [
  "#ef4444",
  "#f97316",
  "#22c55e",
  "#3b82f6",
  "#855cd6",
  "#ec4899",
  "#14b8a6",
  "#eab308"
];

function generateRoomId() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function getRoom(roomId) {
  return rooms.get(String(roomId || "").trim());
}

function getUserColor(room) {
  const usedColors = new Set(
    Array.from(room.users.values()).map((user) => user.userColor)
  );

  return USER_COLORS.find((color) => !usedColors.has(color)) || USER_COLORS[0];
}

function getShapeAssignments(assignments) {
  return Array.from(assignments?.entries() || []).map(([shapeId, assignment]) => ({
    shapeId,
    socketId: assignment.socketId,
    userName: assignment.userName,
    userColor: assignment.userColor
  }));
}

function releaseAssignments(socket, roomId, assignments, event) {
  if (!assignments) return;

  const releasedShapeIds = [];

  for (const [shapeId, assignment] of assignments.entries()) {
    if (assignment.socketId === socket.id) {
      assignments.delete(shapeId);
      releasedShapeIds.push(shapeId);
    }
  }

  for (const shapeId of releasedShapeIds) {
    socket.to(roomId).emit(event, { shapeId });
  }
}

function getUsers(room) {
  return Array.from(room.users.entries()).map(([socketId, user]) => ({
    socketId,
    userName: user.userName,
    userColor: user.userColor
  }));
}

function leavePreviousRooms(socket, nextRoomId) {
  for (const [roomId, room] of rooms.entries()) {
    if (roomId === nextRoomId || !room.users.has(socket.id)) continue;

    const user = room.users.get(socket.id);

    releaseAssignments(socket, roomId, room.locks, "shape-unlocked");
    releaseAssignments(socket, roomId, room.focuses, "shape-blurred");

    room.users.delete(socket.id);
    socket.leave(roomId);

    socket.to(roomId).emit("user-left", {
      socketId: socket.id,
      userName: user.userName,
      userColor: user.userColor,
      users: getUsers(room)
    });

    if (room.users.size === 0) rooms.delete(roomId);
  }
}

io.on("connection", (socket) => {
  socket.on("create-room", ({ shapes, userName }, callback) => {
    let roomId = generateRoomId();

    while (rooms.has(roomId)) {
      roomId = generateRoomId();
    }

    const normalizedUserName =
      String(userName || "").trim() || "Používateľ";

    const room = {
      shapes: Array.isArray(shapes) ? shapes : [],
      locks: new Map(),
      focuses: new Map(),
      users: new Map()
    };

    const userColor = getUserColor(room);

    room.users.set(socket.id, {
      userName: normalizedUserName,
      userColor
    });

    rooms.set(roomId, room);

    leavePreviousRooms(socket, roomId);
    socket.join(roomId);

    callback?.({
      success: true,
      roomId,
      shapes: room.shapes,
      lockedShapes: [],
      focusedShapes: [],
      users: getUsers(room),
      userColor
    });
  });

  socket.on("join-room", ({ roomId, userName }, callback) => {
    const normalizedRoomId = String(roomId || "").trim();
    const normalizedUserName =
      String(userName || "").trim() || "Používateľ";

    if (!/^\d{4}$/.test(normalizedRoomId)) {
      callback?.({
        success: false,
        message: "ID miestnosti musí byť 4-ciferné číslo."
      });
      return;
    }

    const room = getRoom(normalizedRoomId);

    if (!room) {
      callback?.({
        success: false,
        message: "Miestnosť neexistuje."
      });
      return;
    }

    leavePreviousRooms(socket, normalizedRoomId);

    const existingUser = room.users.get(socket.id);
    const userColor = existingUser?.userColor || getUserColor(room);

    room.users.set(socket.id, {
      userName: normalizedUserName,
      userColor
    });

    socket.join(normalizedRoomId);

    callback?.({
      success: true,
      roomId: normalizedRoomId,
      shapes: room.shapes,
      lockedShapes: getShapeAssignments(room.locks),
      focusedShapes: getShapeAssignments(room.focuses),
      users: getUsers(room),
      userColor
    });

    if (!existingUser) {
      socket.to(normalizedRoomId).emit("user-joined", {
        socketId: socket.id,
        userName: normalizedUserName,
        userColor,
        users: getUsers(room)
      });
    }
  });

  socket.on("get-room-state", ({ roomId }, callback) => {
    const id = String(roomId || "").trim();
    const room = getRoom(id);

    if (!room || !room.users.has(socket.id)) {
      callback?.({ success: false });
      return;
    }

    callback?.({
      success: true,
      shapes: room.shapes
    });
  });

  socket.on("canvas-update", ({ roomId, patch } = {}, callback) => {
    const id = String(roomId || "").trim();
    const room = getRoom(id);

    if (!room || !room.users.has(socket.id)) {
      callback?.({ success: false, message: "NOT_IN_ROOM" });
      return;
    }

    if (!patch || !Array.isArray(patch.upserts) || !Array.isArray(patch.removedIds)) {
      callback?.({ success: false, message: "PATCH_REQUIRED" });
      return;
    }

    const mayModify = (shapeId) => {
      const lock = room.locks.get(shapeId);
      return !lock || lock.socketId === socket.id;
    };

    const existingIds = new Set(room.shapes.map((shape) => shape.id));
    const rejectedIds = [];
    const removedIds = [];

    for (const shapeId of new Set(patch.removedIds)) {
      if (typeof shapeId !== "string") continue;

      if (!mayModify(shapeId)) {
        rejectedIds.push(shapeId);
        continue;
      }

      if (existingIds.has(shapeId)) {
        removedIds.push(shapeId);
      }
    }

    const deletions = new Set(removedIds);
    let merged = room.shapes.filter((shape) => !deletions.has(shape.id));
    const upserts = [];

    for (const shape of patch.upserts) {
      if (!shape || typeof shape.id !== "string") continue;

      if (!mayModify(shape.id)) {
        rejectedIds.push(shape.id);
        continue;
      }

      const index = merged.findIndex((item) => item.id === shape.id);

      if (index < 0) {
        merged.push(shape);
        upserts.push(shape);
      } else if (JSON.stringify(merged[index]) !== JSON.stringify(shape)) {
        merged[index] = shape;
        upserts.push(shape);
      }
    }

    let order = null;

    if (Array.isArray(patch.order)) {
      const position = new Map(
        patch.order.map((shapeId, index) => [shapeId, index])
      );

      const previousOrder = merged.map((shape) => shape.id);

      merged = merged
        .map((shape, index) => ({ shape, index }))
        .sort((a, b) => {
          const ai = position.get(a.shape.id);
          const bi = position.get(b.shape.id);

          if (ai === undefined || bi === undefined) {
            return a.index - b.index;
          }

          return ai - bi;
        })
        .map(({ shape }) => shape);

      if (merged.some((shape, index) => shape.id !== previousOrder[index])) {
        order = merged.map((shape) => shape.id);
      }
    }

    if (upserts.length || removedIds.length || order) {
      room.shapes = merged;

      socket.to(id).emit("canvas-update", {
        roomId: id,
        patch: { upserts, removedIds, order }
      });
    }

    callback?.({ success: true, rejectedIds });
  });

  socket.on("shape-lock", ({ roomId, shapeId, userName }, callback) => {
    const normalizedRoomId = String(roomId || "").trim();
    const normalizedShapeId = String(shapeId || "").trim();
    const room = getRoom(normalizedRoomId);

    if (!room || !normalizedShapeId || !room.users.has(socket.id)) {
      callback?.({
        success: false,
        message: "Tvar sa nepodarilo zamknúť."
      });
      return;
    }

    const currentUser = room.users?.get(socket.id);

    const normalizedUserName =
      String(userName || "").trim() ||
      currentUser?.userName ||
      "Používateľ";

    const userColor = currentUser?.userColor || "#ef4444";
    const currentLock = room.locks.get(normalizedShapeId);

    if (currentLock && currentLock.socketId !== socket.id) {
      callback?.({
        success: false,
        message: `Tento tvar práve upravuje ${currentLock.userName}.`
      });
      return;
    }

    if (currentLock?.socketId === socket.id) {
      callback?.({
        success: true,
        shapeId: normalizedShapeId,
        socketId: socket.id
      });
      return;
    }

    room.locks.set(normalizedShapeId, {
      socketId: socket.id,
      userName: normalizedUserName,
      userColor
    });

    socket.to(normalizedRoomId).emit("shape-locked", {
      shapeId: normalizedShapeId,
      socketId: socket.id,
      userName: normalizedUserName,
      userColor
    });

    callback?.({
      success: true,
      shapeId: normalizedShapeId,
      socketId: socket.id,
      userName: normalizedUserName,
      userColor
    });
  });

  socket.on("shape-unlock", ({ roomId, shapeId }) => {
    const normalizedRoomId = String(roomId || "").trim();
    const normalizedShapeId = String(shapeId || "").trim();
    const room = getRoom(normalizedRoomId);

    if (!room || !normalizedShapeId) return;

    const currentLock = room.locks.get(normalizedShapeId);

    if (!currentLock || currentLock.socketId !== socket.id) return;

    room.locks.delete(normalizedShapeId);

    socket.to(normalizedRoomId).emit("shape-unlocked", {
      shapeId: normalizedShapeId
    });
  });

  socket.on("shape-focus", ({ roomId, shapeId, userName }) => {
    const normalizedRoomId = String(roomId || "").trim();
    const normalizedShapeId = String(shapeId || "").trim();
    const room = getRoom(normalizedRoomId);

    if (!room || !normalizedShapeId || !room.users.has(socket.id)) return;

    if (!room.focuses) {
      room.focuses = new Map();
    }

    const currentUser = room.users?.get(socket.id);

    const normalizedUserName =
      String(userName || "").trim() ||
      currentUser?.userName ||
      "Používateľ";

    const userColor = currentUser?.userColor || "#3b82f6";

    for (const [focusedShapeId, focus] of room.focuses.entries()) {
      if (focus.socketId === socket.id && focusedShapeId !== normalizedShapeId) {
        room.focuses.delete(focusedShapeId);

        socket.to(normalizedRoomId).emit("shape-blurred", {
          shapeId: focusedShapeId
        });
      }
    }

    const existingFocus = room.focuses.get(normalizedShapeId);

    if (existingFocus?.socketId === socket.id) return;

    room.focuses.set(normalizedShapeId, {
      socketId: socket.id,
      userName: normalizedUserName,
      userColor
    });

    socket.to(normalizedRoomId).emit("shape-focused", {
      shapeId: normalizedShapeId,
      socketId: socket.id,
      userName: normalizedUserName,
      userColor
    });
  });

  socket.on("shape-blur", ({ roomId, shapeId }) => {
    const normalizedRoomId = String(roomId || "").trim();
    const normalizedShapeId = String(shapeId || "").trim();
    const room = getRoom(normalizedRoomId);

    if (!room || !normalizedShapeId || !room.focuses) return;

    const currentFocus = room.focuses.get(normalizedShapeId);

    if (!currentFocus || currentFocus.socketId !== socket.id) return;

    room.focuses.delete(normalizedShapeId);

    socket.to(normalizedRoomId).emit("shape-blurred", {
      shapeId: normalizedShapeId
    });
  });

  socket.on("disconnect", () => {
    leavePreviousRooms(socket);
  });
});

const PORT = process.env.PORT || 3001;

server.listen(PORT, () => {
  console.log(`Server beží na porte ${PORT}`);
});