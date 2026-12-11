import { rooms, units } from './atlas.ts'
import { glow, label } from './studio.ts'

export function title(c: CanvasRenderingContext2D, touch: boolean, sound: boolean) {
  c.save()
  c.scale(c.canvas.width / 960, c.canvas.width / 960)
  const tall = c.canvas.width === c.canvas.height
  if (tall) {
    c.drawImage(rooms[4], 35, 36, 442, 440, 0, 0, 960, 960)
    c.fillStyle = '#030c19a1'
    c.fillRect(0, 0, 960, 960)
    glow(c, 480, 470, 475, '#fa431bdb')
    c.drawImage(units[1], 30, 218, 325, 325)
    c.drawImage(units[5], 625, 191, 310, 310)
    c.drawImage(units[0], 190, 182, 580, 580)
    c.save()
    c.translate(128, 184)
    c.transform(1, 0, -0.12, 1, 0, 0)
    c.textAlign = 'left'
    c.font = '1000 160px Arial'
    c.fillStyle = '#fff'
    c.fillText('SLOP', 0, 0)
    c.fillStyle = '#ff702b'
    c.fillText('3D', 457, 0)
    c.restore()
    c.fillStyle = '#68ffe2'
    c.beginPath()
    c.roundRect(200, 767, 560, 110, 20)
    c.fill()
    label(c, 'TAP TO START  ›', 480, 838, 42, '#031524')
    label(c, 'SOUND ' + (sound ? 'ON' : 'OFF'), 480, 926, 27)
    c.restore()
    return
  }
  c.drawImage(rooms[4], 37, 80, 438, 322, 0, 0, 960, 600)
  const wash = c.createLinearGradient(0, 0, 900, 300)
  wash.addColorStop(0, '#030914fe')
  wash.addColorStop(0.48, '#03111ae0')
  wash.addColorStop(1, '#21132e31')
  c.fillStyle = wash
  c.fillRect(0, 0, 960, 600)
  glow(c, 705, 260, 327, '#fa431bd0')
  c.drawImage(units[1], 520, 35, 244, 244)
  c.drawImage(units[5], 738, 38, 210, 210)
  c.drawImage(units[0], 468, 94, 487, 487)
  const b = c.createLinearGradient(0, 390, 0, 600)
  b.addColorStop(0, '#01091500')
  b.addColorStop(1, '#020914')
  c.fillStyle = b
  c.fillRect(0, 390, 960, 210)
  label(c, '∞   SLOP SYSTEMS    /    NIGHT SHIFT', 51, 99, 17, '#63ffdf', 'left')
  c.save()
  c.translate(40, 248)
  c.transform(1, 0, -0.12, 1, 0, 0)
  c.font = '1000 111px Arial'
  c.textAlign = 'left'
  c.letterSpacing = '-6px'
  for (let i = 6; i >= 0; i--) {
    c.fillStyle = i ? '#283d57' : '#fff'
    c.fillText('SLOP', 0, i)
    c.fillStyle = i ? '#913715' : '#ff702b'
    c.fillText('3D', 293, i)
  }
  c.restore()
  label(c, 'Last human on call. Ship by Monday.', 50, 300, 20, '#d4e9f7', 'left')
  c.fillStyle = '#6fffe1'
  c.beginPath()
  c.roundRect(50, 369, 316, 68, 10)
  c.fill()
  label(c, touch ? 'TAP TO START  ›' : 'PRESS ANY KEY  ›', 208, 412, 24, '#001426')
  label(
    c,
    touch ? 'MOVE    /    CHECK    /    USE' : 'WASD  Move     F  Check     E  Use     1–4  Tools',
    50,
    529,
    16,
    '#fff',
    'left',
  )
  label(c, (touch ? '' : 'M  /  ') + 'SOUND ' + (sound ? 'ON' : 'OFF'), 50, 563, 15, '#80d2ce', 'left')
  c.restore()
}
