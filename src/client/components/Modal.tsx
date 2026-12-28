export function Modal(p: { title: string; className?: string; close?: () => void; children: React.ReactNode }) {
  return (
    <div className={`modal-back ${p.className ?? ''}`} onClick={p.close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row spread">
          <h3>{p.title}</h3>
          {p.close && (
            <button className="x" onClick={p.close}>
              ✕
            </button>
          )}
        </div>
        {p.children}
      </div>
    </div>
  );
}
