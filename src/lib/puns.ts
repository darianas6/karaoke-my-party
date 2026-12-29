import type { PartyTheme, QueueEntry } from '../types/karaoke.ts';
import { getGroupLabel, getTotalPeople } from '../types/karaoke.ts';

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function getLeadName(entry: QueueEntry): string {
  const first = entry.singers[0]?.name?.trim();
  return first || 'Superstar';
}

function getNamePair(entry: QueueEntry): string {
  const names = entry.singers.map((s) => s.name.trim()).filter(Boolean);
  if (names.length === 0) return 'Superstar';
  if (names.length === 1) {
    const extras = entry.singers[0]?.extraNames?.trim();
    return extras ? `${names[0]} & ${extras}` : names[0];
  }
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

export function getIntroPun(entry: QueueEntry, theme: PartyTheme): string {
  const lead = getLeadName(entry);
  const display = getNamePair(entry);
  const isGroup = getTotalPeople(entry.singers) >= 2;
  const pronounAre = isGroup ? 'are' : 'is';
  const pronounGet = isGroup ? 'get' : 'gets';
  const song = entry.songTitle;

  const pools: Record<PartyTheme, string[]> = {
    birthday: [
      `Make a wish and grab the mic — ${display} ${pronounAre} taking the cake on stage!`,
      `Blow out the candles and turn up the volume: ${lead} ${pronounAre === 'are' ? 'are' : 'is'} ready to celebrate!`,
      `Confetti alert! ${display} ${pronounAre} bringing pure birthday-bash energy to "${song}"!`,
      `No wrapping required — ${display} ${pronounAre} about to deliver the best gift of the night!`,
      `Put on your party hat, ${lead} — it's time to party like it's your encore!`,
      `Sweet notes incoming! ${display} ${pronounAre} icing this performance from start to finish!`,
    ],
    garden: [
      `Stop and smell the melodies — ${display} ${pronounAre} ready to bloom on stage!`,
      `Rooting for you, ${lead}! Time to leaf the crowd speechless!`,
      `Un-be-leaf-able vocals incoming from ${display} — let's watch this track grow!`,
      `Give it up for ${display} — they're about to plant a hit right on this stage!`,
      `No need to hedge your bets, ${lead} is ready to blossom on "${song}"!`,
      `Fresh picks only — ${display} ${pronounAre} bringing full garden-party energy!`,
    ],
    kpop: [
      `Lightsticks up, everyone — ${display} ${pronounAre} debuting right now on "${song}"!`,
      `Bias-wrecker alert! ${lead} ${pronounAre === 'are' ? 'are' : 'is'} about to own the center spotlight!`,
      `Cue the fanchant — ${display} ${pronounAre} delivering main-vocalist energy!`,
      `No skip track ahead! ${display} ${pronounAre} coming back strong with this stage!`,
      `Ready for the encore? ${lead} ${pronounGet} the ultimate killing part on "${song}"!`,
      `All eyes on the camera — ${display} ${pronounAre} bringing world-tour sparkle to the mic!`,
    ],
    rock: [
      `Crank the amp to eleven — ${display} ${pronounAre} about to bring the house down!`,
      `Throw up the horns! ${lead} ${pronounAre === 'are' ? 'are' : 'is'} ready to shred the vocals on "${song}"!`,
      `Soundcheck? Shred check! ${display} ${pronounAre} turning this room into a stadium!`,
      `Plug in and hold on — ${display} ${pronounAre} dropping an arena-sized anthem!`,
      `No power ballad too big: ${lead} ${pronounGet} the spotlight for a face-melting encore!`,
      `Roll out the riffs — ${display} ${pronounAre} here to rock and roll all night!`,
    ],
    classic: [
      `Warm up the applause — ${display} ${pronounAre} stepping up to own the encore!`,
      `Key change? No problem — ${lead} ${pronounAre === 'are' ? 'are' : 'is'} hitting the pitch-perfect spot!`,
      `Clear the stage and grab a mic: ${display} ${pronounAre} ready to raise the tempo!`,
      `Note to self: don't miss ${display} taking on "${song}" right now!`,
      `Measure for measure, ${lead} ${pronounAre === 'are' ? 'are' : 'is'} about to steal the show!`,
      `Sound check complete — ${display} ${pronounAre} ready to sing it from the rafters!`,
    ],
  };

  const options = pools[theme] ?? pools.classic;
  const idx = hashString(`${entry.id}:${theme}:${lead}`) % options.length;
  return options[idx];
}

export function getMergedCallout(entry: QueueEntry): string | null {
  if (!entry.wasMerged) return null;
  const total = getTotalPeople(entry.singers);
  const label = getGroupLabel(total).toLowerCase();
  const countWord = entry.singers.length === 2 ? 'Both' : 'They all';
  if (total === 2) {
    return `${countWord} picked the same song — and now they're a duo!`;
  }
  return `${countWord} picked the same song — and now they're a ${label}!`;
}
