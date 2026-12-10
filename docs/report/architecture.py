"""Draw the system boundary figure used in Section II. Requires ReportLab."""
from reportlab.pdfgen import canvas
from reportlab.lib import colors
from pathlib import Path
from math import atan2,cos,sin,pi
p=Path(__file__).resolve().parent
c=canvas.Canvas(str(p/'architecture.pdf'),pagesize=(520,134),invariant=1,pageCompression=1)
c.setTitle('Agent and vault responsibilities')
ink=colors.HexColor('#172C37');line=colors.HexColor('#50606b')
def txt(x,y,s,sz=9,b=False,align='center'):
 c.setFont('Helvetica-Bold' if b else 'Helvetica',sz);c.setFillColor(ink)
 (c.drawCentredString if align=='center' else c.drawString)(x,y,s)
def box(x,y,w,h,title,body):
 c.setLineWidth(.8);c.setStrokeColor(line);c.setFillColor(colors.HexColor('#F4F7F7'));c.roundRect(x,y,w,h,4,fill=1)
 txt(x+w/2,y+h-15,title,10.5,True)
 for i,s in enumerate(body):txt(x+w/2,y+h-29-i*11,s,8)
def arrow(x,y,u,v,reverse=False):
 c.setFillColor(line);c.setStrokeColor(line);c.setLineWidth(.8);c.line(x,y,u,v)
 for a,b,theta in [(u,v,atan2(v-y,u-x))]+([(x,y,atan2(y-v,x-u))] if reverse else []):
  k=4.5
  g=c.beginPath();g.moveTo(a,b);g.lineTo(a-k*cos(theta-.45),b-k*sin(theta-.45));g.lineTo(a-k*cos(theta+.45),b-k*sin(theta+.45));g.close();c.drawPath(g,stroke=0,fill=1)
box(1,73,150,54,'Reader in Obsidian',['Read or annotate a source','Ask a question or adopt evidence'])
box(182,73,154,54,'Workbench and chat plugins',['Bind selection, draft and version','Resolve links and apply edits'])
box(367,73,152,54,'DSH agent runtime',['Select tools for the turn','Ask the model and record reads'])
arrow(152,100,181,100,True);arrow(337,100,366,100,True)
box(43,5,192,46,'Current vault',['Original files and linked note blocks','Local journal, project memory, optional index'])
box(283,5,192,46,'Model connection',['Gemini for the recorded case','Tool-capable local endpoint also configurable'])
arrow(222,72,172,52,True);arrow(421,72,404,52,True)
c.showPage();c.save()
