// CS2 console commands for highlights.

import type { Frag } from "../engine/highlights.ts";

/** The command copied for a highlight: jump to it and, optionally, watch from the player's eyes. */
export function gotoCommand(frag: Pick<Frag, "tick" | "player">, specPlayer: boolean): string {
  const goto = `demo_gototick ${frag.tick}`;
  if (!specPlayer || !frag.player) return goto;
  return `${goto}; spec_player "${frag.player.replace(/"/g, "")}"`;
}

export const playdemoCommand = (demoName: string) => `playdemo ${demoName}`;

