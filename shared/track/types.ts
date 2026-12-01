import type { TrackId } from '../types';

export type BoosterType = 'standard' | 'double' | 'mega' | 'jump';
export type RailStyle = 'normal' | 'low' | 'none';
export type SectionKind =
  | 'straight' | 'curve' | 'banked' | 'loop' | 'corkscrew' | 'jump' | 'drop' | 'spiral' | 'bridge' | 'split' | 'close';

export interface BoosterDef { at: number; length?: number; type: BoosterType; d?: number; width?: number }

export interface SegmentCommon {
  label?: string;
  kind?: SectionKind; // override for display/AI
  width?: number;
  rails?: RailStyle;
  transparent?: boolean;
  checkpoint?: boolean;
  boosters?: BoosterDef[];
  items?: number[];
  bolts?: { from: number; to: number; count: number; d?: number }[];
  obstacles?: { at: number; d: number }[];
  split?: number;
}

export type SegmentDef = SegmentCommon & (
  | { type: 'straight'; length: number; climb?: number }
  | { type: 'curve'; angle: number; radius: number; bank?: number; climb?: number }
  | { type: 'spiral'; turns: number; radius: number; climb: number; bank?: number; dir?: 1 | -1 }
  | { type: 'loop'; radius: number; shift?: number }
  | { type: 'corkscrew'; length: number; radius: number; turns: number; dir?: 1 | -1 }
  | { type: 'jump'; rampLength: number; rampAngle: number; gap: number; landingLength: number; designSpeed: number; midCheckpoint?: boolean }
);

export type ThemeId = 'garage' | 'bedroom' | 'neon' | 'desert' | 'sky';

export interface TrackDef {
  id: TrackId;
  name: string;
  tagline: string;
  theme: ThemeId;
  difficulty: 1 | 2 | 3;
  start: { x: number; y: number; z: number; heading: number };
  width: number;
  finishAt: number;
  trackColor?: string;
  pillarColor?: string;
  segments: SegmentDef[];
}

export interface Booster { s0: number; s1: number; d: number; half: number; type: BoosterType }
export interface Checkpoint { s: number; kind: 'finish' | 'normal' | 'air' }
export interface TrackItem { s: number; d: number }
export interface Section { s0: number; s1: number; kind: SectionKind; label: string }
