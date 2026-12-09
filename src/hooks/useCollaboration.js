import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { buildCanvasPatch } from "../utils/collaborationHistory";

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || "http://localhost:3001";

function emptyPatch() {
  return { upserts: new Map(), removedIds: new Set(), order: null };
}

function updatePresence(items, item) {
  return items.some((previous) => previous.shapeId === item.shapeId)
    ? items.map((previous) => previous.shapeId === item.shapeId ? item : previous)
    : [...items, item];
}

export default function useCollaboration({
  shapesRef, dragInfoRef, roomIdRef, roomReadyRef,
  replaceCanvas, selectedId, selectedIds, setSelectedId,
  setSelectedIds, clearSelection, resetOwnHistory,
  setDraft, setDragInfo
}) {
  const [roomId, setRoomId] = useState("");
  const [userName, setUserName] = useState("");
  const [connectionStatus, setConnectionStatus] = useState("offline");
  const [lockedShapes, setLockedShapes] = useState([]);
  const [focusedShapes, setFocusedShapes] = useState([]);
  const [roomUsers, setRoomUsers] = useState([]);

  const [roomModal, setRoomModal] = useState(null);
  const [joinInput, setJoinInput] = useState("");
  const [roomError, setRoomError] = useState("");
  const [userNameInput, setUserNameInput] = useState("");

  const socketRef = useRef(null);
  const selectionLockIdsRef = useRef([]);
  const pendingPatchRef = useRef(emptyPatch());
  const patchTimerRef = useRef(null);
  const userNameRef = useRef("");

  function getCurrentUserName() {
    return userName.trim() || "Používateľ";
  }

  function isOwnPresence(item) {
    return Boolean(item?.socketId && socketRef.current?.id === item.socketId);
  }

  function filterOwnPresence(items = []) {
    return items.filter((item) => !isOwnPresence(item));
  }

  function getShapeLock(shapeId) {
    return lockedShapes.find((item) => item.shapeId === shapeId) ?? null;
  }

  function isShapeLocked(shapeId) {
    const lock = getShapeLock(shapeId);
    return Boolean(lock && !isOwnPresence(lock));
  }

  function showRoomError(message) {
    setRoomError(message);
    setRoomModal({ type: "error" });
  }

  function clearPatchTimer() {
    if (patchTimerRef.current !== null) {
      clearTimeout(patchTimerRef.current);
      patchTimerRef.current = null;
    }
  }

  function clearPendingPatch() {
    clearPatchTimer();
    pendingPatchRef.current = emptyPatch();
  }

  function flushPendingPatch() {
    clearPatchTimer();

    const pending = pendingPatchRef.current;

    if (!pending.upserts.size && !pending.removedIds.size && !pending.order) return;

    const socket = socketRef.current;

    if (!socket?.connected || !roomReadyRef.current || !roomIdRef.current) return;

    const payload = {
      roomId: roomIdRef.current,
      patch: {
        upserts: [...pending.upserts.values()],
        removedIds: [...pending.removedIds],
        order: pending.order
      }
    };

    pendingPatchRef.current = emptyPatch();

    socket.emit("canvas-update", payload, (response) => {
      if (response?.rejectedIds?.length && payload.roomId === roomIdRef.current) {
        socket.emit("get-room-state", { roomId: roomIdRef.current }, (snapshot) => {
          if (!snapshot?.success || !Array.isArray(snapshot.shapes)) return;

          const changed = new Set(response.rejectedIds);
          const authoritative = new Map(snapshot.shapes.map((shape) => [shape.id, shape]));
          const next = shapesRef.current.filter((shape) => !changed.has(shape.id));

          for (const id of changed) {
            const shape = authoritative.get(id);
            if (shape) next.push(shape);
          }

          replaceCanvas(next);
        });
      }
    });
  }

  function syncShapes(nextShapes, beforeShapes, immediate = false) {
    if (!roomIdRef.current || !socketRef.current || !roomReadyRef.current) return;

    const patch = buildCanvasPatch(beforeShapes, nextShapes);
    if (!patch) return;

    const pending = pendingPatchRef.current;

    for (const shape of patch.upserts) {
      pending.removedIds.delete(shape.id);
      pending.upserts.set(shape.id, shape);
    }

    for (const id of patch.removedIds) {
      pending.upserts.delete(id);
      pending.removedIds.add(id);
    }

    if (patch.order) pending.order = patch.order;

    if (immediate) {
      flushPendingPatch();
    } else if (patchTimerRef.current === null) {
      patchTimerRef.current = setTimeout(flushPendingPatch, 34);
    }
  }

  useEffect(() => {
    const socket = socketRef.current;
    const currentRoomId = roomIdRef.current;
    const nextLockIds = [...new Set([...selectedIds, selectedId].filter(Boolean))];

    if (!socket || !currentRoomId || !roomReadyRef.current) {
      selectionLockIdsRef.current = nextLockIds;
      return;
    }

    const previousLockIds = selectionLockIdsRef.current;

    for (const shapeId of previousLockIds) {
      if (!nextLockIds.includes(shapeId)) {
        socket.emit("shape-unlock", { roomId: currentRoomId, shapeId });
      }
    }

    for (const shapeId of nextLockIds) {
      if (!previousLockIds.includes(shapeId)) {
        socket.emit("shape-lock", {
          roomId: currentRoomId,
          shapeId,
          userName: getCurrentUserName()
        }, (response) => {
          if (!response?.success) {
            setSelectedIds((prev) => prev.filter((id) => id !== shapeId));
            setSelectedId((prev) => prev === shapeId ? null : prev);

            showRoomError(response?.message || "Tento tvar práve drží iný používateľ.");
          }
        });
      }
    }

    selectionLockIdsRef.current = nextLockIds;
  }, [selectedId, selectedIds, roomId, userName, connectionStatus]);

  useEffect(() => {
    const socket = io(SOCKET_URL);
    socketRef.current = socket;

    socket.on("connect", () => {
      const previousRoomId = roomIdRef.current;

      if (!previousRoomId) {
        setConnectionStatus("online");
        return;
      }

      roomReadyRef.current = false;
      setConnectionStatus("connecting");

      socket.emit("join-room", {
        roomId: previousRoomId,
        userName: userNameRef.current || "Používateľ"
      }, (response) => {
        if (!response?.success) {
          roomReadyRef.current = false;
          setConnectionStatus("offline");
          showRoomError(response?.message || "Miestnosť už nie je dostupná. Pripoj sa znova.");
          return;
        }

        clearPendingPatch();
        roomReadyRef.current = true;
        setConnectionStatus("online");

        setLockedShapes(filterOwnPresence(response.lockedShapes || []));
        setFocusedShapes(filterOwnPresence(response.focusedShapes || []));
        setRoomUsers(response.users || []);

        if (Array.isArray(response.shapes)) {
          replaceCanvas(response.shapes);
        }

        selectionLockIdsRef.current = [];
        setRoomId(previousRoomId);
      });
    });

    socket.on("disconnect", () => {
      roomReadyRef.current = false;
      clearPendingPatch();
      setConnectionStatus("offline");
      setLockedShapes([]);
      setFocusedShapes([]);
      setRoomUsers([]);
      selectionLockIdsRef.current = [];
    });

    socket.on("canvas-update", ({ roomId: incomingRoomId, patch, shapes: remoteShapes } = {}) => {
      if (incomingRoomId && incomingRoomId !== roomIdRef.current) return;

      const localShapes = shapesRef.current;
      let nextShapes;

      if (patch && Array.isArray(patch.upserts) && Array.isArray(patch.removedIds)) {
        const locallyModified = new Set([
          ...pendingPatchRef.current.upserts.keys(),
          ...pendingPatchRef.current.removedIds
        ]);

        const activeDrag = dragInfoRef.current;

        if (activeDrag?.shapeId) locallyModified.add(activeDrag.shapeId);

        for (const id of activeDrag?.shapeIds || []) {
          locallyModified.add(id);
        }

        const removed = new Set(patch.removedIds.filter((id) => !locallyModified.has(id)));

        nextShapes = localShapes.filter((shape) => !removed.has(shape.id));

        for (const shape of patch.upserts) {
          if (!shape || typeof shape.id !== "string" || locallyModified.has(shape.id)) continue;

          const index = nextShapes.findIndex((item) => item.id === shape.id);

          if (index < 0) nextShapes.push(shape);
          else nextShapes[index] = shape;
        }

        if (Array.isArray(patch.order)) {
          const positions = new Map(patch.order.map((id, index) => [id, index]));

          nextShapes = nextShapes
            .map((shape, index) => ({ shape, index }))
            .sort((a, b) => {
              const ai = positions.get(a.shape.id);
              const bi = positions.get(b.shape.id);

              if (ai === undefined || bi === undefined) return a.index - b.index;

              return ai - bi;
            })
            .map(({ shape }) => shape);
        }
      } else if (Array.isArray(remoteShapes)) {
        nextShapes = remoteShapes;
      } else {
        return;
      }

      if (JSON.stringify(localShapes) === JSON.stringify(nextShapes)) return;

      replaceCanvas(nextShapes);

      setSelectedId((prev) =>
        prev && nextShapes.some((shape) => shape.id === prev) ? prev : null
      );
    });

    function updateUsers({ users }) {
      if (Array.isArray(users)) setRoomUsers(users);
    }

    socket.on("user-joined", updateUsers);
    socket.on("user-left", updateUsers);

    socket.on("shape-locked", ({ shapeId, socketId, userName, userColor }) => {
      if (socketId && socketId === socket.id) return;

      setLockedShapes((prev) => updatePresence(prev, {
        shapeId, socketId,
        userName: userName || "Používateľ",
        userColor: userColor || "#ef4444"
      }));
    });

    socket.on("shape-unlocked", ({ shapeId }) => {
      setLockedShapes((prev) => prev.filter((item) => item.shapeId !== shapeId));
    });

    socket.on("shape-focused", ({ shapeId, socketId, userName, userColor }) => {
      if (socketId && socketId === socket.id) return;

      setFocusedShapes((prev) => updatePresence(prev, {
        shapeId, socketId,
        userName: userName || "Používateľ",
        userColor: userColor || "#3b82f6"
      }));
    });

    socket.on("shape-blurred", ({ shapeId }) => {
      setFocusedShapes((prev) => prev.filter((item) => item.shapeId !== shapeId));
    });

    return () => {
      clearPendingPatch();
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);

  function lockShape(shapeId, onSuccess) {
    if (!shapeId) return;
    if (roomIdRef.current && !roomReadyRef.current) return;

    if (!roomIdRef.current || !socketRef.current) {
      onSuccess?.();
      return;
    }

    const existingLock = getShapeLock(shapeId);

    if (existingLock) {
      showRoomError(`Tento tvar práve upravuje ${existingLock.userName}.`);
      return;
    }

    socketRef.current.emit("shape-lock", {
      roomId: roomIdRef.current,
      shapeId,
      userName: getCurrentUserName()
    }, (response) => {
      if (!response?.success) {
        showRoomError(response?.message || "Tento tvar práve upravuje iný používateľ.");
        return;
      }

      onSuccess?.(response);
    });
  }

  function unlockShape(shapeId) {
    if (!shapeId) return;

    setLockedShapes((prev) => prev.filter((item) => item.shapeId !== shapeId));

    if (!roomIdRef.current || !socketRef.current) return;

    socketRef.current.emit("shape-unlock", {
      roomId: roomIdRef.current,
      shapeId
    });
  }

  function initializeRoom(response, normalizedUserName) {
    setRoomId(response.roomId);

    roomIdRef.current = response.roomId;
    roomReadyRef.current = true;
    userNameRef.current = normalizedUserName;

    clearPendingPatch();
    selectionLockIdsRef.current = [];

    setLockedShapes(filterOwnPresence(response.lockedShapes ?? []));
    setFocusedShapes(filterOwnPresence(response.focusedShapes ?? []));
    setRoomUsers(Array.isArray(response.users) ? response.users : []);

    resetOwnHistory();
  }

  function createRoom() {
    setRoomError("");
    setUserNameInput(userName || "");
    setRoomModal({ type: "create" });
  }

  function confirmCreateRoom() {
    const normalizedUserName = userNameInput.trim();

    if (!normalizedUserName) {
      setRoomError("Zadaj svoje meno.");
      return;
    }

    setUserName(normalizedUserName);

    if (!socketRef.current) {
      showRoomError("Server nie je dostupný.");
      return;
    }

    socketRef.current.emit("create-room", {
      shapes: shapesRef.current,
      userName: normalizedUserName
    }, (response) => {
      if (!response?.success) {
        showRoomError("Miestnosť sa nepodarilo vytvoriť.");
        return;
      }

      initializeRoom(response, normalizedUserName);
      setRoomModal({ type: "created", roomId: response.roomId });
    });
  }

  function openJoinRoomModal() {
    setJoinInput("");
    setUserNameInput(userName || "");
    setRoomError("");
    setRoomModal({ type: "join" });
  }

  function joinRoom() {
    const normalizedRoomId = joinInput.trim();
    const normalizedUserName = userNameInput.trim();

    setRoomError("");

    if (!normalizedUserName) {
      setRoomError("Zadaj svoje meno.");
      return;
    }

    if (!/^\d{4}$/.test(normalizedRoomId)) {
      setRoomError("ID miestnosti musí byť 4-ciferné číslo.");
      return;
    }

    if (!socketRef.current) {
      setRoomError("Server nie je dostupný.");
      return;
    }

    setUserName(normalizedUserName);

    socketRef.current.emit("join-room", {
      roomId: normalizedRoomId,
      userName: normalizedUserName
    }, (response) => {
      if (!response?.success) {
        setRoomError(response?.message || "Nepodarilo sa pripojiť k miestnosti.");
        return;
      }

      initializeRoom(response, normalizedUserName);

      if (Array.isArray(response.shapes)) {
        replaceCanvas(response.shapes);
        clearSelection();
        setDraft(null);
        setDragInfo(null);
      }

      setRoomModal({ type: "joined", roomId: response.roomId });
    });
  }

  function closeRoomModal() {
    setRoomModal(null);
    setRoomError("");
  }

  return {
    socketRef, roomId, connectionStatus, lockedShapes, focusedShapes,
    roomUsers, roomModal, joinInput, setJoinInput,
    roomError, setRoomError, userNameInput, setUserNameInput,
    createRoom, confirmCreateRoom, openJoinRoomModal, joinRoom,
    closeRoomModal, isShapeLocked, isOwnPresence, lockShape,
    unlockShape, syncShapes, flushPendingPatch
  };
}