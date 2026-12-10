import { UserPlus, LinkInterlocked } from "lucide-react";
import { ToolbarGroup, IconButton } from "./ToolbarControls";

function ParticipantAvatar({ participant, title }) {
  return (
    <span className="participant-avatar"
      style={{ backgroundColor: participant.userColor || "#855cd6" }}
      title={title}>
      {(participant.userName || "?").trim().slice(0, 1).toUpperCase()}
    </span>
  );
}

export default function ToolbarRoomTools({
  roomId,
  onCreateRoom,
  onJoinRoom,
  connectionStatus,
  roomUsers = [],
  currentSocketId
}) {
  const isOnline = connectionStatus === "online";

  function getParticipantName(participant) {
    return `${participant.userName}${participant.socketId === currentSocketId ? " (ja)" : ""}`;
  }

  return (
    <ToolbarGroup title="Miestnosť" className="room-tools">
      <IconButton onClick={onCreateRoom} title="Vytvoriť miestnosť">
        <UserPlus />
      </IconButton>

      <IconButton onClick={onJoinRoom} title="Pripojiť sa k miestnosti">
        <LinkInterlocked />
      </IconButton>

      {roomId && (
        <span className="room-label-compact" title={`Aktuálna miestnosť: ${roomId}`}>
          {roomId}
        </span>
      )}

      {roomId && roomUsers.length > 0 && (
        <details className="participants-dropdown">
          <summary className="participants-summary"
            title="Zobraziť účastníkov miestnosti">
            <span className="participants-list">
              {roomUsers.slice(0, 3).map((participant) => (
                <ParticipantAvatar
                  key={participant.socketId}
                  participant={participant}
                  title={getParticipantName(participant)}
                />
              ))}
            </span>

            <span className="participants-count">{roomUsers.length}</span>
          </summary>

          <div className="participants-popover">
            <strong>Účastníci ({roomUsers.length})</strong>

            {roomUsers.map((participant) => (
              <div className="participants-person" key={participant.socketId}>
                <ParticipantAvatar participant={participant} />
                <span>{getParticipantName(participant)}</span>
              </div>
            ))}
          </div>
        </details>
      )}

      <span className={`connection-dot compact ${isOnline ? "online" : "offline"}`}
        title={isOnline ? "Server pripojený" : "Server odpojený"} />
    </ToolbarGroup>
  );
}