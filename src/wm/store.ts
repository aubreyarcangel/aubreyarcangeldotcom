import { getApp } from '../apps/registry.tsx'
import type { AppId, AppPropsMap, Geom, WindowState } from '../apps/types.ts'
import { NARROW_QUERY, openingRect } from './placement.ts'

export interface WmState {
  windows: WindowState[]
  seq: number
}

export type WmAction =
  | { type: 'open'; appId: AppId; props: AppPropsMap[AppId] }
  | { type: 'close'; id: string }
  | { type: 'closeAll' }
  | { type: 'update'; id: string; patch: Partial<AppPropsMap[AppId]> }
  | { type: 'geom'; id: string; geom: Geom }
  | { type: 'maximize'; id: string; maximized: boolean }

export const initialState: WmState = { windows: [], seq: 0 }

const SLOTS = 8

export function reducer(state: WmState, action: WmAction): WmState {
  switch (action.type) {
    case 'open': {
      const seq = state.seq + 1
      // Lowest cascade slot not used by an open window, so a new window
      // never lands exactly on top of an existing one.
      const used = new Set(state.windows.map((w) => w.slot))
      let slot = seq % SLOTS
      for (let i = 0; i < SLOTS; i++) {
        if (!used.has(i)) {
          slot = i
          break
        }
      }
      const win: WindowState = {
        id: `${action.appId}-${seq}`,
        appId: action.appId,
        props: action.props,
        slot,
        maximized: false,
        geom: openingRect(
          getApp(action.appId).size,
          slot,
          getApp(action.appId).dialog,
          matchMedia(NARROW_QUERY).matches,
        ),
      }
      return { windows: [...state.windows, win], seq }
    }
    case 'close':
      return {
        ...state,
        windows: state.windows.filter((w) => w.id !== action.id),
      }
    case 'closeAll':
      return { ...state, windows: [] }
    case 'geom':
      return {
        ...state,
        windows: state.windows.map((w) =>
          w.id === action.id ? { ...w, geom: action.geom } : w,
        ),
      }
    case 'maximize':
      return {
        ...state,
        windows: state.windows.map((w) =>
          w.id === action.id ? { ...w, maximized: action.maximized } : w,
        ),
      }
    case 'update':
      return {
        ...state,
        windows: state.windows.map((w) =>
          w.id === action.id
            ? { ...w, props: { ...w.props, ...action.patch } as typeof w.props }
            : w,
        ),
      }
  }
}
