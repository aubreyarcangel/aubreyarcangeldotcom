import { parseLevel } from './rules.ts'

/**
 * Floor 2, "The Software Factory": a build pipeline. Legend in rules.ts.
 * Route: the intake (start, bottom left) opens onto the assembly lines,
 * where the eval suite waits by the door. East through the build hall to the
 * storeroom and its Approval; the APPROVE? door in the build hall's north
 * wall leads to the QA lab. The API key is in the office off the lab, and
 * the API-key door in the lab's north wall opens the release room and its
 * DEPLOY switch. The parts store above the assembly lines is optional.
 * Two secrets ('*'): a closet below the assembly lines (floppy disk) and one
 * west of the QA lab (SKILL.md). The release room's east end, by DEPLOY, is
 * kept clear.
 */
export const LEVEL2_ROWS = [
  '                                                                ',
  '                                                                ',
  '                              ########################E#######  ',
  '                              #..............................#  ',
  '                              #..............................#  ',
  '                              #.............l................#  ',
  '                              #.....CCC......................#  ',
  '                              #.....CCC......................#  ',
  '                              #.....CCC...................s..#  ',
  '                              #..............................#  ',
  '                              #...s..........t...............#  ',
  '                              #..............................#  ',
  '                              #..........................h...#  ',
  '                              #..............................#  ',
  '  #####################       ###########I####################  ',
  '  #...................#       Q.....................Q           ',
  '  #......c..........g.#       Q.z...............t...QVVVVVVVVV  ',
  '  #.........h.........########Q...........s.........Q........V  ',
  '  #...................#.......Q.....................Q......k.V  ',
  '  #...CCC......CCC....#.......Q....QQQ......QQQ.....Q........V  ',
  '  #...CCC......CCC....#.m.....*....QQQ......QQQ.....Q...c....V  ',
  '  #...CCC......CCC....#.......Q.....................D........V  ',
  '  #...................#.......Q..c.....h............Q........V  ',
  '  #...................#.......Q.....................Q..s.....V  ',
  '  #...s.........l.....########Q....QQQ......QQQ.....Q.......gV  ',
  '  #.......CCCC........#       Q....QQQ......QQQ.....Q........V  ',
  '  #.......CCCC........#       Q..l..................QVVVVVVVVV  ',
  '  #..t............s...#       Q...................s.Q           ',
  '  #...................#       Q.t................r..Q           ',
  '  #...................#       Q.....................Q           ',
  '  KKKKKKKKKKKKKDKKKKKKKKKKKKKKQQQQQQQQQQYQQQQQQQQQQQQ           ',
  '  K...........................P...................P             ',
  '  K.g.......................t.P...................P             ',
  '  K.................h....s....P................c..P             ',
  '  K...........................P...................P             ',
  '  K...KKKKKKKK...KKKKKKKKKK...P....CCC.....CCC....P             ',
  '  K...KKKKKKKK...KKKKKKKKKK...P....CCC.....CCC..l.P             ',
  '  K...........................P....CCC.....CCC....P###########  ',
  '  K...........................P...................P..........#  ',
  '  K......s............s....c..D.......s...........P.....g....#  ',
  '  K..l........................P..........t....s...P...s......#  ',
  '  K...........................P...................P..........#  ',
  '  K...KKKKKKKK...KKKKKKKKKK...P....CCC............D..........#  ',
  '  K...KKKKKKKK...KKKKKKKKKK...P....CCC.....CCC....P..........#  ',
  '  K...........................P.h..CCC.....CCC....P..........#  ',
  '  K...........................P............CCC....P.......a..#  ',
  '  K.e..........s..............P...................P..t.......#  ',
  '  K.............t.............P..t.......h......b.P###########  ',
  '  K...........................P...................P             ',
  '  KKKKKDKKKKKKKKKKK*KKKKKKKKKKPPPPPPPPPPPPPPPPPPPPP             ',
  '  #..........#  #......#                                        ',
  '  #........g.#  #......#                                        ',
  '  #..........#  #......#                                        ',
  '  #.......s..#  #..f...#                                        ',
  '  #..........#  #......#                                        ',
  '  #......t...#  ########                                        ',
  '  #..........#                                                  ',
  '  #..........#                                                  ',
  '  #....^.....#                                                  ',
  '  #.........c#                                                  ',
  '  ############                                                  ',
  '                                                                ',
  '                                                                ',
  '                                                                ',
] as const

export const LEVEL2 = parseLevel('The Software Factory', LEVEL2_ROWS, 210)
