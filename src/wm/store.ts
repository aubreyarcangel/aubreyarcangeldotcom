import type { AppId, AppPropsMap, WindowState } from '../apps/types.ts'

export interface WmState {
  windows: WindowState[]
  seq: number
}

export type WmAction =
  | { type: 'open'; appId: AppId; props: AppPropsMap[AppId] }
  | { type: 'close'; id: string }
  | { type: 'update'; id: string; patch: Partial<AppPropsMap[AppId]> }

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
      }
      return { windows: [...state.windows, win], seq }
    }
    case 'close':
      return {
        ...state,
        windows: state.windows.filter((w) => w.id !== action.id),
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
