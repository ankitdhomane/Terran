import type { GameView } from '@shared/engine';
import { COSTS, FRONTIER_COSTS, GUILDS, GUILD_GOOD, RESOURCES, type ResourceCounts } from '@shared/types';
import { GOOD_NAMES, GUILD_NAMES, PERK_NAMES, discardLimitFor } from '@shared/frontier';
import { Modal } from '@client/components/Modal';
import { ResIcon } from '@client/components/ResIcon';
import { asState } from '../state';
import { PERK_TEXT } from '../frontier/GuildPanel';

/** A row of small card pictures for a cost. */
function Cost({ cost }: { cost: Partial<ResourceCounts> }) {
  return (
    <span className="rc-cost">
      {RESOURCES.flatMap((r) => Array.from({ length: cost[r] ?? 0 }, (_, i) => <ResIcon key={`${r}${i}`} r={r} />))}
    </span>
  );
}

/** The "?" card: building costs, the 7 rule and, in Frontier, wardens, raids and what each guild level gives. */
export function RulesCard({ v, close }: { v: GameView; close: () => void }) {
  const limit = discardLimitFor(asState(v), v.you);
  const frontier = !!v.frontier;
  return (
    <Modal title="Rules at a glance" close={close}>
      <div className="rules-card">
        <section>
          <h4>Build</h4>
          <ul className="rc-list">
            <li>
              <b>Road</b> <Cost cost={COSTS.road} />
            </li>
            <li>
              <b>Village</b> <span className="muted">1 point</span> <Cost cost={COSTS.village} />
            </li>
            <li>
              <b>Town</b> <span className="muted">2 points, pays double</span> <Cost cost={COSTS.town} />
            </li>
            {!frontier && (
              <li>
                <b>Fortune card</b> <Cost cost={COSTS.fortune} />
              </li>
            )}
          </ul>
          <p className="muted small">Villages need a gap of one corner to any other building and must touch your road (except the two opening ones).</p>
        </section>
        <section>
          <h4>Rolling a 7</h4>
          <p>
            Nothing is paid. Anyone holding more than <b>{limit}</b> cards gives up half. Then the roller moves the Raider and takes a card from a player beside it.
            {frontier && ' In Frontier the Robber stays put until the raiders first land.'}
          </p>
        </section>
        <section>
          <h4>Points</h4>
          <p>
            First to <b>{v.settings.pointsToWin}</b> on their own turn wins. Grand Route (longest road, 5+) and{' '}
            {frontier ? 'Capitals, Shields and the Trader' : 'Most Robbers (3+ played)'} add points.
          </p>
        </section>
        {frontier && (
          <>
            <section>
              <h4>Wardens</h4>
              <ul className="rc-list">
                <li>
                  <b>Place a Scout</b> <Cost cost={FRONTIER_COSTS.warden} />
                </li>
                <li>
                  <b>Activate</b> <Cost cost={FRONTIER_COSTS.activate} />
                </li>
                <li>
                  <b>Promote</b> <span className="muted">Scout to Guard; Champion needs Citadel</span> <Cost cost={FRONTIER_COSTS.promote} />
                </li>
                <li>
                  <b>Rampart</b> <span className="muted">+2 to your 7 limit</span> <Cost cost={FRONTIER_COSTS.rampart} />
                </li>
              </ul>
              <p className="muted small">Active wardens can move along your roads, push a weaker rival warden away or chase the Robber.</p>
            </section>
            <section>
              <h4>Raids</h4>
              <p>
                When the fleet reaches the island, the raiders are as strong as all the Towns on the board. If the active wardens match them, the top defender gets a Shield (1
                point). If not, the weakest defenders with Towns each lose one. Afterwards every warden rests.
              </p>
            </section>
            <section>
              <h4>Guilds</h4>
              <p className="muted small">Level n costs n goods of the guild's kind. With level n you draw a Guild card when its omen shows a red die of n+1 or less.</p>
              <ul className="rc-list">
                {GUILDS.map((g) => (
                  <li key={g}>
                    <b>{GUILD_NAMES[g]}</b> <span className="muted">pays in {GOOD_NAMES[GUILD_GOOD[g]]}</span>
                    <br />
                    <small>
                      Level 3, {PERK_NAMES[g]}: {PERK_TEXT[g]} Level 4: the guild's Capital on a Town you pick (2 points, safe from raids) if nobody has it; level 5 takes it from a holder below 5.
                    </small>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </Modal>
  );
}
