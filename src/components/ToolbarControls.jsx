export function ToolbarGroup({ title, className = "", children }) {
  return (
    <div className={`toolbar-group-box ${className}`} title={title}>
      {children}
    </div>
  );
}

export function IconButton({ active, disabled, onClick, title, children }) {
  return (
    <button
      className={active ? "icon-button active" : "icon-button"}
      disabled={disabled}
      onClick={disabled ? undefined : onClick}
      title={title}
      type="button"
    >
      {children}
    </button>
  );
}