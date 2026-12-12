// Maps the weapon identifiers found in CS2 game events (as reported by demoparser2) to the
// display names and weapon types used by cs-demo-analyzer, so both engines produce the same
// highlight text.

type WeaponInfo = readonly [name: string, type: string];

const WEAPONS: Record<string, WeaponInfo> = {
  ak47: ["AK-47", "rifle"],
  aug: ["AUG", "rifle"],
  awp: ["AWP", "sniper"],
  bizon: ["PP-Bizon", "smg"],
  c4: ["C4", "equipment"],
  planted_c4: ["C4", "equipment"],
  cz75a: ["CZ75 Auto", "pistol"],
  deagle: ["Desert Eagle", "pistol"],
  decoy: ["Decoy Grenade", "grenade"],
  decoy_projectile: ["Decoy Grenade", "grenade"],
  elite: ["Dual Berettas", "pistol"],
  famas: ["FAMAS", "rifle"],
  fiveseven: ["Five-SeveN", "pistol"],
  flashbang: ["Flashbang", "grenade"],
  flashbang_projectile: ["Flashbang", "grenade"],
  g3sg1: ["G3SG1", "sniper"],
  galilar: ["Galil AR", "rifle"],
  glock: ["Glock-18", "pistol"],
  hegrenade: ["HE Grenade", "grenade"],
  hegrenade_projectile: ["HE Grenade", "grenade"],
  hkp2000: ["P2000", "pistol"],
  incgrenade: ["Incendiary Grenade", "grenade"],
  inferno: ["Molotov", "grenade"],
  m249: ["M249", "machine_gun"],
  m4a1: ["M4A4", "rifle"],
  m4a1_silencer: ["M4A1", "rifle"],
  m4a1_silencer_off: ["M4A1", "rifle"],
  mac10: ["MAC-10", "smg"],
  mag7: ["MAG-7", "shotgun"],
  molotov: ["Molotov", "grenade"],
  molotov_projectile: ["Molotov", "grenade"],
  mp5sd: ["MP5-SD", "smg"],
  mp7: ["MP7", "smg"],
  mp9: ["MP9", "smg"],
  negev: ["Negev", "machine_gun"],
  nova: ["Nova", "shotgun"],
  p250: ["P250", "pistol"],
  p90: ["P90", "smg"],
  revolver: ["R8 Revolver", "pistol"],
  sawedoff: ["Sawed-Off", "shotgun"],
  scar20: ["SCAR-20", "sniper"],
  sg556: ["SG 553", "rifle"],
  smokegrenade: ["Smoke Grenade", "grenade"],
  smokegrenade_projectile: ["Smoke Grenade", "grenade"],
  ssg08: ["SSG 08", "sniper"],
  taser: ["Zeus x27", "equipment"],
  tec9: ["Tec-9", "pistol"],
  ump45: ["UMP-45", "smg"],
  usp_silencer: ["USP-S", "pistol"],
  usp_silencer_off: ["USP-S", "pistol"],
  xm1014: ["XM1014", "shotgun"],
  world: ["World", "world"],
  worldspawn: ["World", "world"],
  trigger_hurt: ["World", "world"],
};

/** `side` is the killer's side: fire kills are named after the grenade that side buys, as cs-demo-analyzer does. */
export function weaponInfo(raw: string | undefined | null, side = 0): WeaponInfo {
  const id = (raw ?? "").toLowerCase().replace(/^weapon_/, "");
  if (id === "inferno") return side === 3 ? ["Incendiary Grenade", "grenade"] : ["Molotov", "grenade"];
  if (!id) return ["World", "world"];
  const known = WEAPONS[id];
  if (known) return known;
  if (id.startsWith("knife") || id === "bayonet" || id.startsWith("knifegg")) return ["Knife", "melee"];
  return [id, "unknown"];
}
