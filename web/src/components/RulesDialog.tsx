import { RotateCcw } from "lucide-react";
import { DEFAULT_RULES, LAST_SECOND, LOW_HP, STYLE_TAGS, WEAPON_FILTERS, type HighlightRules } from "../engine/highlights.ts";
import { Dialog } from "./Dialog.tsx";
import { Select } from "./Select.tsx";

interface Props {
  open: boolean;
  onClose: () => void;
  rules: HighlightRules;
  onChange: (rules: HighlightRules) => void;
}

function Choice<T extends number>({ value, options, onChange, label }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented full" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} role="radio" aria-checked={value === o.v} className={value === o.v ? "is-active" : ""} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Check({ checked, onChange, title, hint }: { checked: boolean; onChange: (v: boolean) => void; title: string; hint?: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {title}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

/** Which highlights are found. The list, the text export, the cfg and every other export follow these rules. */
export function RulesDialog({ open, onClose, rules, onChange }: Props) {
  const set = (patch: Partial<HighlightRules>) => onChange({ ...rules, ...patch });
  const isDefault = JSON.stringify(rules) === JSON.stringify(DEFAULT_RULES);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Highlight rules"
      subtitle="What counts as a highlight. The list and every export follow these rules."
      className="dialog-narrow"
      footer={
        <>
          <button className="btn btn-ghost small" onClick={() => onChange(DEFAULT_RULES)} disabled={isDefault}>
            <RotateCcw size={13} /> Reset to defaults
          </button>
          <button className="btn btn-primary small" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="rules">
        <section>
          <div className="section-label">Multi-kills from</div>
          <Choice
            label="Multi-kills from"
            value={rules.minKills}
            onChange={(minKills) => set({ minKills })}
            options={[
              { v: 2, label: "2k" },
              { v: 3, label: "3k" },
              { v: 4, label: "4k" },
              { v: 5, label: "Aces only" },
            ]}
          />
        </section>

        <section>
          <div className="section-label">Clutches from</div>
          <Choice
            label="Clutches from"
            value={rules.minClutch}
            onChange={(minClutch) => set({ minClutch })}
            options={[
              { v: 1, label: "1v1" },
              { v: 2, label: "1v2" },
              { v: 3, label: "1v3" },
              { v: 4, label: "1v4" },
              { v: 5, label: "1v5" },
            ]}
          />
          <small className="muted">Clutches won with {LOW_HP} HP or less get a low-HP tag.</small>
        </section>

        <section>
          <div className="section-label">Kills that count</div>
          <Select className="full" label="Weapons" value={rules.weapons} onChange={(weapons) => set({ weapons })} options={WEAPON_FILTERS.map((w) => ({ value: w.id, label: w.label }))} />
          <Check checked={rules.headshotsOnly} onChange={(headshotsOnly) => set({ headshotsOnly })} title="Headshots only" hint="Only headshot kills count towards a multi-kill." />
        </section>

        <section>
          <div className="section-label">Single kills</div>
          <Check checked={rules.knife} onChange={(knife) => set({ knife })} title="Knife kills" />
          <Check checked={rules.zeus} onChange={(zeus) => set({ zeus })} title="Zeus kills" />
          <small className="muted">Single kills in one of these styles are highlights of their own. Every highlight is tagged with its styles either way.</small>
          <div className="chips">
            {STYLE_TAGS.map((s) => {
              const on = rules.styleSingles.includes(s.id);
              return (
                <button
                  key={s.id}
                  className={`chip${on ? " is-selected" : ""}`}
                  aria-pressed={on}
                  onClick={() => set({ styleSingles: on ? rules.styleSingles.filter((x) => x !== s.id) : [...rules.styleSingles, s.id] })}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <div className="section-label">Big moments</div>
          <Check checked={rules.ninjaDefuse} onChange={(ninjaDefuse) => set({ ninjaDefuse })} title="Ninja defuses" hint="Defused while Terrorists were still alive." />
          <Check checked={rules.lastSecondDefuse} onChange={(lastSecondDefuse) => set({ lastSecondDefuse })} title="Last-second defuses" hint={`Defused with ${LAST_SECOND} second or less on the bomb.`} />
          <Check checked={rules.ecoWin} onChange={(ecoWin) => set({ ecoWin })} title="Eco-round wins" hint="Rounds won on an eco against a full buy." />
          <small className="muted">Pistol-round aces are always listed, and pistol rounds are tagged.</small>
        </section>
      </div>
    </Dialog>
  );
}
