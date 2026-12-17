import { useState } from 'react';
import type { GameView } from '@shared/engine';
import type { RoomInfo } from '@shared/protocol';
import { BankPanel } from './BankPanel';
import { LogPanel } from './LogPanel';
import { PlayersPanel } from './PlayersPanel';

/** The right-hand column, with a Players tab and a Log tab (log plus bank). */
export function SidePanel({ v, acting, members }: { v: GameView; acting: string[]; members: RoomInfo['members'] }) {
  const [tab, setTab] = useState<'players' | 'log'>('players');
  return (
    <aside className="side">
      <div className="tabs">
        <button className={tab === 'players' ? 'on' : ''} onClick={() => setTab('players')}>
          Players
        </button>
        <button className={tab === 'log' ? 'on' : ''} onClick={() => setTab('log')}>
          Log
        </button>
      </div>
      <LogPanel v={v} hidden={tab !== 'log'} />
      <BankPanel v={v} hidden={tab !== 'log'} />
      <PlayersPanel v={v} acting={acting} members={members} hidden={tab !== 'players'} />
    </aside>
  );
}
