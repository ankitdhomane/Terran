import type { GameView } from '@shared/engine';
import type { RoomInfo } from '@shared/protocol';
import { BankPanel } from './BankPanel';
import { LogPanel } from './LogPanel';
import { PlayersPanel } from './PlayersPanel';

/**
 * The right-hand column: log, bank and the other players. On phones this becomes a strip of
 * small player cards above the board, and the log opens as a sheet from the log button.
 */
export function SidePanel(p: { v: GameView; acting: string[]; members: RoomInfo['members']; logOpen: boolean; closeLog: () => void }) {
  return (
    <aside className={`side ${p.logOpen ? 'log-open' : ''}`}>
      <div className="log-sheet">
        <div className="log-sheet-head">
          <b>Game log</b>
          <button className="x" onClick={p.closeLog} aria-label="Close log">
            ✕
          </button>
        </div>
        <LogPanel v={p.v} open={p.logOpen} />
      </div>
      <BankPanel v={p.v} className="side-bank" />
      <PlayersPanel v={p.v} acting={p.acting} members={p.members} />
    </aside>
  );
}
