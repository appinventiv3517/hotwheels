import { create } from 'zustand';
import type { CameraMode } from '@turbo/shared';
import { load, save } from '../services/storage';

export type Quality = 'low' | 'medium' | 'high';
export interface SettingsState {
  master: number; sfx: number; music: number; engine: number;
  camera: CameraMode; quality: Quality; shake: boolean; speedLines: boolean; showFps: boolean; minimap: boolean;
}
const defaults: SettingsState = {
  master: 0.8, sfx: 0.9, music: 0.45, engine: 0.7, camera: 'standard', quality: 'high', shake: true, speedLines: true, showFps: false, minimap: true,
};
const KEY = 'turbo-tracks:settings';
export const useSettings = create<SettingsState & { set(p: Partial<SettingsState>): void }>((set, get) => ({
  ...load(KEY, defaults),
  set(p) { set(p); const { set: _s, ...d } = { ...get(), ...p }; void _s; save(KEY, d); },
}));
