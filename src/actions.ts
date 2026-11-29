import type { Action, AppId, AppPropsMap, OpenFn } from './apps/types.ts'

export function runAction(action: Action, open: OpenFn) {
  switch (action.type) {
    case 'app':
      // The Action union pairs appId with its props; TS can't correlate them
      // through the generic OpenFn, so widen here.
      ;(open as (id: AppId, props: AppPropsMap[AppId]) => void)(
        action.appId,
        action.props,
      )
      break
    case 'url':
      window.open(action.url, '_blank', 'noopener,noreferrer')
      break
    case 'error':
      open('error-dialog', { message: action.message })
      break
  }
}
