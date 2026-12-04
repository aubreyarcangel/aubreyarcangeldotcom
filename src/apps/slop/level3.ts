import { parseLevel } from './rules.ts'

/**
 * Floor 3, "Production": the live system. Legend in rules.ts.
 * Route: the on-call bridge (start, bottom left) opens onto the production
 * hall, a loop around a central bank of racks. The Approval is at the far
 * end of the change board, east of the hall. The hall's APPROVE? door in its
 * north wall leads to the canary cages; the secrets vault east of them holds
 * the API key. Two doors (one from the canaries, one from the vault) open
 * onto the incident room, where Trash Mountain is back. The API-key door
 * at its east end opens the release booth, and the rollout ramp south of
 * the booth ends at the DEPLOY switch.
 * Two secrets ('*'): a closet below the change board (floppy disk) and one
 * east of the vault (SKILL.md).
 */
export const LEVEL3_ROWS = [
  '                                                                ',
  '                                                                ',
  '  NNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNN  ',
  '  N..............................................N...........N  ',
  '  N.g..n....................................u....N...........N  ',
  '  N...n.n...............x........................N........s..N  ',
  '  N.........NNNN......................NNNN.......N..l........N  ',
  '  N.........NNNN......................NNNN.......N...........N  ',
  '  N..............................................I...........N  ',
  '  N.......................NNNN...................N...........N  ',
  '  N.......................NNNN...................N......t....N  ',
  '  N...s............................o...........t.N...........N  ',
  '  N.c.....t..z......t.........t..................N.........g.N  ',
  '  N..............................................N...........N  ',
  '  NNNNNNNNDNNNNNNNNNNNNNNNNNNNNVVVVVVVDVVVVVVVNNNNNNNNNNNDNNNN  ',
  '  N...........................N..............V       H.......H  ',
  '  N.s.............t.........g.N..t..t..b...k.V       H.......H  ',
  '  N.........l.............u...N..............V       H..u....H  ',
  '  N...........................N..............V       H.......H  ',
  '  N.....RRRR........RRRR......N....VV...VV...V       H.......H  ',
  '  N.....RRRR........RRRR......N....VV...VV...VVVVVVVVV.t.....H  ',
  '  N.....RRRR........RRRR......D.l..VV...VV...V.......V.......H  ',
  '  N............w............r.N....VV...VV...V.......V.....u.H  ',
  '  N...c.......................N....VV...VV...V....m..V.......H  ',
  '  N...........RRRR............N............n.*.......V.......H  ',
  '  N...........RRRR............N..w........n..V.......V.......H  ',
  '  N.....u.....RRRR.......o....N.......u....n.V.......V.......H  ',
  '  N..t.....................c..N..............VVVVVVVVV.l.....H  ',
  '  N...........................NVVVVVVVVVVVVVVV       H.......H  ',
  '  HHHHHHHHHHHHHHHHHHYHHHHHHHHHHHHHHHHHHHHH           H.......H  ',
  '  H......................................H           H....h..H  ',
  '  H.......s..............u.............g.H           H.......H  ',
  '  H......................................H           H..s....H  ',
  '  H...RRRR................t.......RRRR...H           H.......H  ',
  '  H...RRRR........................RRRR...H           HHHHHEHHH  ',
  '  H......................................H                      ',
  '  H...........RRRRRRRRRRRRRRRR...........H                      ',
  '  H...........RRRRRRRRRRRRRRRR...........HOOOOOOOOOOOOOOOOOOOO  ',
  '  H.c.........RRRRRRRRRRRRRRRR......u....H...................O  ',
  '  H...........RRRRRRRRRRRRRRRR...........H.................c.O  ',
  '  H...........RRRRRRRRRRRRRRRR...........H...s...............O  ',
  '  H...........RRRRRRRRRRRRRRRR...........H...................O  ',
  '  H...........RRRRRRRRRRRRRRRR...........H...................O  ',
  '  H......................................D...................O  ',
  '  H...RRRR....................c...RRRR...H........w..........O  ',
  '  H...RRRR............h...........RRRR...H...................O  ',
  '  H.........t............................H................a..O  ',
  '  H.e..........................t......l..H..t............s...O  ',
  '  H......................................H...................O  ',
  '  HHHHHHDHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHOOOOOOOOOOO*OOOOOOOO  ',
  '  H............H                                 O.......O      ',
  '  H............H                                 O.......O      ',
  '  H..t.........H                                 O...f...O      ',
  '  H.........c..H                                 O.......O      ',
  '  H............H                                 O.......O      ',
  '  H............H                                 OOOOOOOOO      ',
  '  H..s.........H                                                ',
  '  H............H                                                ',
  '  H.....^......H                                                ',
  '  H........g...H                                                ',
  '  H............H                                                ',
  '  HHHHHHHHHHHHHH                                                ',
  '                                                                ',
  '                                                                ',
] as const

/**
 * Par: Floor 1's 180 s scaled by the balance bot's median clear times
 * (mid skill, 100 seeds: 96 s here, 155 s on Floor 1), rounded to 1:50.
 */
export const LEVEL3 = parseLevel('Production', LEVEL3_ROWS, 110)
