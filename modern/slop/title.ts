export function title(c:CanvasRenderingContext2D,touch:boolean,sound:boolean){
 const {width:w,height:h}=c.canvas
 c.save()
 c.scale(w/960,h/600)
 const wash=c.createLinearGradient(0,0,0,600)
 wash.addColorStop(0,'#02101a73');wash.addColorStop(.48,'#001322b0');wash.addColorStop(.8,'#040c16')
 c.fillStyle=wash;c.fillRect(0,0,960,600)
 c.textAlign='center'
 function text(s:string,y:number,size:number,color='#e8ffff'){
  c.font='bold '+size+'px Arial';c.fillStyle=color;c.fillText(s,480,y)
 }
 text('D A T A   C E N T E R     /     0 1',101,17,'#82fff0')
 c.save();c.translate(480,262);c.transform(1,0,-.12,1,0,0)
 c.font='1000 158px Arial';c.lineWidth=5
 c.shadowColor='#000b';c.shadowBlur=20
 for(let i=9;i>=0;i--){
  c.fillStyle=i?'#284556':'#f2ffff'
  c.fillText('SLOP',-106,i)
  c.shadowBlur=0;c.fillStyle=i?'#117977':'#62ffdf'
  c.fillText('3D',234,i)
 }
 c.restore()
 text('Tidy the data center. Ship.',322,30)
 c.fillStyle='#61ffde';c.beginPath();c.roundRect(311,389,338,72,36);c.fill()
 text(touch?'TAP TO START':'PRESS ANY KEY',435,24,'#062330')
 text(touch?'Drag to move   /   CHECK to test   /   USE to open':'WASD   Move      •      F   Check      •      E   Use      •      1 – 4   Tools',522,21)
 text((touch?'':'M   /   ')+'SOUND '+(sound?'ON':'OFF'),566,17,'#91babc')
 c.restore()
}
