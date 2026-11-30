import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { findHits, listFiles, wordPattern } from './textGuardsLib.ts'

const OWN_FILES = ['src/textGuards.test.ts', 'src/textGuardsLib.ts']

function expectNone(hits: string[], why: string): void {
  assert.deepEqual(hits, [], `${why}\n  ${hits.join('\n  ')}\n`)
}

describe('text guards', () => {
  it('names no famous early-1990s shooter or its studio', () => {
    // The names are assembled from fragments so this file does not contain
    // them as plain text and trip its own guard (or a grep for them).
    const names = [['wolf', 'enstein'].join(''), ['do', 'om'].join(''), ['id', ' ', 'soft', 'ware'].join('')]
    const pattern = wordPattern(names.map((n) => n.replace(' ', '\\s+')))
    const files = listFiles(['src', 'README.md', 'index.html'])
    // favorites.ts holds a pre-existing Internet Explorer favorite that names a classic game on purpose.
    expectNone(findHits(files, pattern, [...OWN_FILES, 'src/apps/ie/favorites.ts']), 'Game or studio name found:')
  })

  it('keeps the game in src/apps/slop free of violent wording', () => {
    const pattern = wordPattern([
      'kill', 'kills', 'killed', 'killing', 'dead', 'death', 'die', 'dies', 'died', 'dying',
      'gun', 'guns', 'shoot', 'shoots', 'shooting', 'shot', 'shots', 'weapon', 'weapons',
      'blood', 'bloody', 'gore', 'corpse', 'murder', 'enemy', 'enemies',
    ])
    expectNone(
      findHits(listFiles(['src/apps/slop']), pattern),
      'Violent word in the game. Problems are "problems", they get "resolved", the player "uses a tool":',
    )
  })

  it('uses American spelling', () => {
    const pattern = wordPattern(
      [
        'grey', 'greys', 'catalogue', 'dialogue', 'dialogues', 'licence', 'defence', 'offence', 'towards',
        'whilst', 'amongst', 'learnt', 'artefact', 'artefacts', 'programme', 'programmes', 'judgement',
        // -re
        'centre', 'centres', 'centred', 'metre', 'metres', 'litre', 'litres', 'theatre', 'fibre', 'calibre',
        'sombre', 'spectre', 'lustre', 'meagre', 'manoeuvre',
        // -yse
        'analyse', 'analysed', 'analysing', 'paralyse', 'paralysed', 'catalyse',
        // -lled / -lling
        'cancelled', 'cancelling', 'labelled', 'labelling', 'levelled', 'levelling', 'modelled', 'modelling',
        'travelled', 'travelling', 'traveller', 'signalled', 'signalling', 'fuelled', 'fuelling', 'totalled',
        'totalling', 'channelled', 'channelling', 'tunnelled', 'dialled', 'dialling', 'panelled', 'equalled',
        'equalling', 'marvellous', 'jewellery', 'counsellor',
      ],
      [
        // -our
        'colour', 'favour', 'behaviour', 'neighbour', 'honour', 'humour', 'labour', 'flavour', 'harbour',
        'rumour', 'armour', 'endeavour', 'vapour', 'odour', 'savour',
        // -ise
        'summaris', 'organis', 'recognis', 'normalis', 'initialis', 'optimis(?!t|m)', 'quantis', 'synchronis',
        'authoris', 'customis', 'prioritis', 'categoris', 'characteris', 'memoris', 'minimis', 'maximis',
        'serialis', 'deserialis', 'standardis', 'stabilis', 'utilis', 'visualis', 'localis', 'finalis(?!t)',
        'apologis(?!t)', 'realis(?!t|m)', 'specialis(?!t|m)', 'criticis(?!m)', 'randomis', 'sanitis', 'tokenis',
        'vectoris', 'emphasise', 'emphasised', 'emphasising', 'generalis', 'centralis', 'personalis',
        'capitalis(?!t|m)', 'symbolis(?!m)', 'formalis(?!t|m)', 'harmonis', 'modernis(?!t|m)',
      ],
    )
    const files = listFiles(['src', 'README.md'])
    expectNone(findHits(files, pattern, OWN_FILES), 'British spelling found (use American):')
  })
})
