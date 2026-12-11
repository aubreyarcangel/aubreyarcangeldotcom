export const floors = [
  {
    name: 'The Harness',
    color: '#36e8e1',
    signal: 'HUMANS ON CALL',
    metric: '01',
    notice: 'Welcome to the Harness. Your entire team has been promoted to software.',
    lines: [
      ['HUMAN', 'OVERSIGHT', 'IS OUR BOTTLENECK.'],
      ['TEAM', 'PHOTO', 'ALL 8,192 OF US.'],
      ['YOU ARE', 'ESSENTIAL', 'UNTIL MONDAY.'],
    ],
  },
  {
    name: 'The Software Factory',
    color: '#ffad42',
    signal: 'OUTPUT',
    metric: '+10,000%',
    notice: 'Factory output is up ten thousand percent. Please stop reading the code.',
    lines: [
      ['MOVE', 'FAST.', 'ROLL BACK FASTER.'],
      ['REVIEW', 'QUEUE', 'ETA  2064'],
      ['WRITE', 'MORE.', 'READ LESS.'],
    ],
  },
  {
    name: 'Production',
    color: '#ff5942',
    signal: 'SYSTEM STATUS',
    metric: 'GREEN',
    notice: 'Production is on fire. The status page is green. Please keep it that way.',
    lines: [
      ['NO OPEN', 'INCIDENTS', 'TICKETS DISABLED.'],
      ['THIS IS', 'FINE.', 'THERMAL LIMIT  184%'],
      ['PLEASE', 'HOLD.', 'ON CALL IS YOU.'],
    ],
  },
]
export const failure = [
  ['SLOP', '+8,402 LOC   /   0 TESTS', 'DELETE UNUSED OUTPUT'],
  ['HALLUCINATION', '[1] SOURCE NOT FOUND', 'CITATION 404'],
  ['RUNAWAY LOOP', 'while (true) { retry() }', 'RETRYING'],
  ['GREEN PR', '✓ ALL 0 TESTS PASSED', 'REVIEW REQUESTED'],
  ['OVERTHINKER', 'THINKING…', 'TOKEN LIMIT EXCEEDED'],
  ['SUB-AGENT', 'DELEGATING TO SELF', 'SPAWNING A HELPER'],
  ['TRASH MOUNTAIN', 'node_modules   /   9 TB', 'INSTALLING PEERS'],
  ['FLAKY TEST', 'PASS  /  FAIL', 'WORKS ON MY MACHINE'],
]
export function floorIndex(name: string) {
  return Math.max(
    0,
    floors.findIndex((f) => f.name === name),
  )
}
