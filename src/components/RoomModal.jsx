export default function RoomModal({
  roomModal,
  joinInput,
  setJoinInput,
  userNameInput,
  setUserNameInput,
  roomError,
  setRoomError,
  onCreateConfirm,
  onJoinConfirm,
  onClose
}) {
  if (!roomModal) return null;

  const isCreate = roomModal.type === "create";
  const isJoin = roomModal.type === "join";
  const isCreated = roomModal.type === "created";
  const isJoined = roomModal.type === "joined";

  const onConfirm = isCreate ? onCreateConfirm : onJoinConfirm;

  function handleNameChange(event) {
    setUserNameInput(event.target.value);
    setRoomError?.("");
  }

  function handleCodeChange(event) {
    const value = event.target.value.replace(/\D/g, "").slice(0, 4);

    setJoinInput(value);
    setRoomError?.("");
  }

  function handleKeyDown(event) {
    if (event.key === "Enter") {
      onConfirm();
    }

    if (event.key === "Escape") {
      onClose();
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-card"
        onMouseDown={(event) => event.stopPropagation()}
      >
        {(isCreate || isJoin) && (
          <>
            <div className="modal-icon">
              {isCreate ? "👥" : "↪"}
            </div>

            <h2 className="modal-title">
              {isCreate
                ? "Vytvoriť miestnosť"
                : "Pripojiť sa k miestnosti"}
            </h2>

            <p className="modal-text">
              {isCreate
                ? "Zadaj meno, ktoré budú vidieť ostatní počas spoločného kreslenia."
                : "Zadaj svoje meno a 4-ciferné ID miestnosti."}
            </p>

            <input
              className="modal-input"
              value={userNameInput}
              onChange={handleNameChange}
              onKeyDown={isCreate ? handleKeyDown : undefined}
              autoFocus
              placeholder="Tvoje meno"
            />

            {isJoin && (
              <input
                className="modal-input modal-code-input"
                value={joinInput}
                onChange={handleCodeChange}
                onKeyDown={handleKeyDown}
                placeholder="1234"
                inputMode="numeric"
                maxLength={4}
              />
            )}

            {roomError && (
              <div className="modal-error">{roomError}</div>
            )}

            <div className="modal-actions">
              <button
                className="modal-secondary-button"
                type="button"
                onClick={onClose}
              >
                Zrušiť
              </button>

              <button
                className="modal-primary-button"
                type="button"
                onClick={onConfirm}
              >
                {isCreate ? "Vytvoriť" : "Pripojiť"}
              </button>
            </div>
          </>
        )}

        {(isCreated || isJoined) && (
          <>
            <div className="modal-icon">✓</div>

            <h2 className="modal-title">
              {isCreated ? "Miestnosť vytvorená" : "Pripojené"}
            </h2>

            <p className="modal-text">
              {isCreated
                ? "Zdieľaj toto 4-ciferné číslo s ďalším používateľom."
                : "Si pripojená k miestnosti:"}
            </p>

            <div className="modal-room-code">
              {roomModal.roomId}
            </div>

            <button
              className="modal-primary-button"
              type="button"
              onClick={onClose}
            >
              {isCreated ? "Hotovo" : "Pokračovať"}
            </button>
          </>
        )}

        {roomModal.type === "error" && (
          <>
            <div className="modal-icon">!</div>

            <h2 className="modal-title">Chyba</h2>

            <p className="modal-text">
              {roomError || "Nastala chyba."}
            </p>

            <button
              className="modal-primary-button"
              type="button"
              onClick={onClose}
            >
              Zavrieť
            </button>
          </>
        )}
      </div>
    </div>
  );
}