// The editor: pure operations on a play, and undo and redo. Imports only the engine (spec §8).
export { EditError } from './check'
export {
  addPlayer, applyFormation, freshId, movePlayer, relabelPlayer, removePlayer, renamePlay, setJob, setRole, setWhy,
  type Formation, type NewPlayer, type Removal, type Spot,
} from './players'
export {
  addAction, changeAction, drawRun, moveAction, removeAction, runOrigin, setActions, setBallEvents, setPath, type Drawn,
} from './actions'
export { commit, historyOf, MOST_STEPS, redo, redoLabel, undo, undoLabel, type History, type Step } from './history'
