using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Windows.Forms;
using System.Diagnostics;
using System.Text;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Linq;

class Signature : Form {
 [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] static extern bool ReleaseCapture();
 [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h,int msg,IntPtr wp,IntPtr lp);
 static string temp=AppDomain.CurrentDomain.BaseDirectory;
 static string version=Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
 static string local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
 static string standard=Path.Combine(local,"Programs","COTERIA HUB");
 static string fallback=standard;
 string folder;
 readonly bool progress;
 readonly Process parent;
 readonly Stopwatch clock=Stopwatch.StartNew();
 readonly Timer timer=new Timer();
 readonly ToolTip hint=new ToolTip();
 readonly Bitmap logo;
 float scale;
 int hover=-1;
 double value,goal=4;
 long nextScan,done;
 bool success;
 static Color C(string hex){return ColorTranslator.FromHtml("#"+hex);}
 static string Here(string file){return Path.Combine(temp,file);}
 [STAThread] static int Main(string[] args){
  try{
   SetProcessDPIAware();
   Application.EnableVisualStyles();
   Application.SetCompatibleTextRenderingDefault(false);
   if(args.Length<2)return 1;
   fallback=Path.GetFullPath(args[1]);
   bool preview=args[0]=="preview";
   using(var window=new Signature(args[0]=="progress",args.Length>2&&!preview?Process.GetProcessById(int.Parse(args[2])):null)){
    if(preview){
     window.folder=fallback;
     window.Save("choose.png");
     using(var copy=new Signature(true,null)){copy.value=64;copy.Save("progress.png");}
     return 0;
    }
    Application.Run(window);
    if(window.progress&&window.success)File.WriteAllText(Here("closed"),"ok");
    return window.success?0:2;
   }
  }catch(Exception e){MessageBox.Show(e.Message,"COTERIA HUB",MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;}
 }
 Signature(bool mode,Process owner){
  progress=mode;parent=owner;folder=fallback;
  using(var s=Assembly.GetExecutingAssembly().GetManifestResourceStream("logo"))
  using(var im=Image.FromStream(s))logo=new Bitmap(im);
  Text="Установка COTERIA HUB";Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
  FormBorderStyle=FormBorderStyle.None;StartPosition=FormStartPosition.CenterScreen;
  DoubleBuffered=true;AutoScaleMode=AutoScaleMode.None;BackColor=C("100c0e");
  using(var g=CreateGraphics())scale=Math.Min(g.DpiX/96f,Math.Min(Screen.PrimaryScreen.WorkingArea.Width/740f,Screen.PrimaryScreen.WorkingArea.Height/414f));
  ClientSize=new Size((int)(740*scale),(int)(414*scale));
  using(var outline=Outline(ClientSize.Width,ClientSize.Height,12*scale)){
   Region=new Region(outline);
  }
  timer.Interval=30;timer.Tick+=TickUI;
  Shown+=delegate{timer.Start();Activate();};
  FormClosed+=delegate{timer.Stop();};
  KeyPreview=true;
  KeyDown+=(o,e)=>{if(progress)return;if(e.KeyCode==Keys.Enter)Confirm();else if(e.KeyCode==Keys.Escape)Close();else if(e.KeyCode==Keys.F2)Browse();};
 }
 protected override void Dispose(bool disposing){
  if(disposing){timer.Dispose();hint.Dispose();if(logo!=null)logo.Dispose();if(parent!=null)parent.Dispose();}
  base.Dispose(disposing);
 }
 static GraphicsPath Outline(float width,float height,float radius){
  var path=new GraphicsPath();
  float d=2*radius;
  path.AddArc(0,0,d,d,180,90);
  path.AddArc(width-d,0,d,d,270,90);
  path.AddArc(width-d,height-d,d,d,0,90);
  path.AddArc(0,height-d,d,d,90,90);
  path.CloseFigure();
  return path;
 }
 void Save(string file){
  using(var b=new Bitmap(1480,828))using(var g=Graphics.FromImage(b)){scale=2;using(var edge=Outline(1480,828,24)){g.SetClip(edge);Draw(g);}b.Save(file,System.Drawing.Imaging.ImageFormat.Png);}
 }
 void Browse(){
  using(var dlg=new FolderBrowserDialog()){
   dlg.Description="Выберите папку для COTERIA HUB. В ней будет создана отдельная папка приложения.";
   dlg.SelectedPath=Path.GetDirectoryName(folder);
   if(dlg.ShowDialog(this)!=DialogResult.OK)return;
   var d=new DirectoryInfo(dlg.SelectedPath);
   folder=String.Equals(d.Name,"COTERIA HUB",StringComparison.OrdinalIgnoreCase)?d.FullName:Path.Combine(d.FullName,"COTERIA HUB");
   Invalidate();
  }
 }
 void Confirm(){
  try{
   var dir=new DirectoryInfo(folder);
   if(dir.Parent==null||folder.Length>200||folder.Contains("\n")||folder.Contains("\r"))throw new IOException("Выберите более короткий путь к папке приложения.");
   bool previous=String.Equals(folder,fallback,StringComparison.OrdinalIgnoreCase)&&File.Exists(Path.Combine(folder,"COTERIA HUB.exe"));
   if(dir.Exists&&!previous&&dir.EnumerateFileSystemInfos().Any())throw new IOException("Эта папка уже содержит файлы. Выберите другую папку.");
   if(dir.Exists&&(dir.Attributes&FileAttributes.ReparsePoint)!=0)throw new IOException("Выберите обычную папку, без перенаправления.");
   var drive=new DriveInfo(Path.GetPathRoot(folder));
   if(drive.DriveType!=DriveType.Fixed)throw new IOException("Выберите папку на локальном диске.");
   if(drive.AvailableFreeSpace<Payload.Size+16777216L)throw new IOException("Недостаточно места на диске.");
   dir.Create();
   using(new FileStream(Path.Combine(folder,Path.GetRandomFileName()),FileMode.CreateNew,FileAccess.Write,FileShare.None,1,FileOptions.DeleteOnClose)){}
   File.WriteAllText(Here("choice.ini"),"[Setup]\r\nDirectory="+folder+"\r\n",Encoding.Unicode);
   success=true;Close();
  }catch(Exception ex){MessageBox.Show(this,ex.Message,"Папка установки",MessageBoxButtons.OK,MessageBoxIcon.Warning);}
 }
 static long SizeOf(string dir){
  if(!Directory.Exists(dir))return 0;
  long n=0;
  foreach(var item in new DirectoryInfo(dir).EnumerateFileSystemInfos()){
   if((item.Attributes&FileAttributes.ReparsePoint)!=0)continue;
   if(item is FileInfo)n+=((FileInfo)item).Length;
   else n+=SizeOf(item.FullName);
  }
  return n;
 }
 void TickUI(object sender,EventArgs e){
  if(progress){
   long now=clock.ElapsedMilliseconds;
   if(parent!=null&&parent.HasExited){Close();return;}
   if(now>=nextScan&&done==0){
    nextScan=now+120;
    if(File.Exists(Here("status.ini"))){goal=100;done=now+1;}
    else try{
     if(Directory.GetFiles(temp,"app-*.7z").Length>0)goal=Math.Max(goal,10);
     long staged=SizeOf(Here("7z-out"));
     if(staged>0){
      double extracted=Math.Min(1,staged/(double)Payload.Size);
      double copied=extracted>.9?Math.Min(1,SizeOf(folder)/(double)Payload.Size):0;
      goal=Math.Max(goal,10+55*extracted+26*copied);
     }
    }catch(IOException){}catch(UnauthorizedAccessException){}
   }
   value=Math.Min(goal,value+Math.Max(1.0,(goal-value)*.17));
   if(done>0&&now-done>950&&value>=100){success=true;Close();return;}
  }
  if(WindowState!=FormWindowState.Minimized)Invalidate();
 }
 protected override void OnFormClosing(FormClosingEventArgs e){
  if(progress&&!success&&e.CloseReason==CloseReason.UserClosing&&parent!=null&&!parent.HasExited){e.Cancel=true;WindowState=FormWindowState.Minimized;}
  base.OnFormClosing(e);
 }
 int Hit(MouseEventArgs e){
  float x=e.X/scale,y=e.Y/scale;
  if(y<49&&x>650)return x<690?1:progress?-1:2;
  if(!progress&&x>=340&&x<=696){
   if(y>=158&&y<=195&&x>590)return 3;
   if(y>=196&&y<=252)return 3;
   if(y>=260&&y<=293&&x<510)return 4;
   if(y>=310&&y<=355)return 5;
  }
  return -1;
 }
 protected override void OnMouseMove(MouseEventArgs e){
  base.OnMouseMove(e);int hit=Hit(e);if(hover==hit)return;
  hover=hit;Cursor=hit<0?Cursors.Default:Cursors.Hand;
  hint.SetToolTip(this,hit==3?folder:hit==1?"Свернуть":hit==2?"Закрыть":null);
 }
 protected override void OnMouseDown(MouseEventArgs e){
  base.OnMouseDown(e);
  if(e.Button==MouseButtons.Left&&Hit(e)<0&&e.Y<52*scale){ReleaseCapture();SendMessage(Handle,161,(IntPtr)2,IntPtr.Zero);}
 }
 protected override void OnMouseClick(MouseEventArgs e){
  base.OnMouseClick(e);if(e.Button!=MouseButtons.Left)return;
  switch(Hit(e)){case 1:WindowState=FormWindowState.Minimized;break;case 2:Close();break;case 3:Browse();break;case 4:folder=standard;break;case 5:Confirm();break;}
 }
 static void LabelAt(Graphics g,string txt,float x,float y,float size,string color="faf5f5",int align=0,string face="Segoe UI Semibold"){
  using(var f=new Font(face,size,FontStyle.Regular,GraphicsUnit.Pixel))
  using(var brush=new SolidBrush(C(color)))
  using(var fmt=new StringFormat()){fmt.Alignment=(StringAlignment)align;g.DrawString(txt,f,brush,new PointF(x,y),fmt);}
 }
 static void Box(Graphics g,float x,float y,float w,float h,float r,string color){
  using(var p=new GraphicsPath())using(var b=new SolidBrush(C(color))){
   float d=r*2;p.AddArc(x,y,d,d,180,90);p.AddArc(x+w-d,y,d,d,270,90);p.AddArc(x+w-d,y+h-d,d,d,0,90);p.AddArc(x,y+h-d,d,d,90,90);p.CloseFigure();g.FillPath(b,p);
  }
 }
 protected override void OnPaint(PaintEventArgs e){Draw(e.Graphics);}
 void Draw(Graphics g){
  g.ScaleTransform(scale,scale);g.SmoothingMode=SmoothingMode.AntiAlias;g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;g.InterpolationMode=InterpolationMode.HighQualityBicubic;
  using(var back=new SolidBrush(C("100c0e")))g.FillRectangle(back,0,0,740,414);
  double t=clock.Elapsed.TotalSeconds;
  using(var bg=new LinearGradientBrush(new Point(0,0),new Point(302,416),C("ce0d31"),C("390313")))g.FillRectangle(bg,0,0,300,414);
  var saved=g.Save();g.SetClip(new Rectangle(0,0,300,414));
  for(int i=0;i<94;i++){
   float r=(float)(6+3*i+1.6*Math.Sin(.14*i-.85*t));
   int a=(int)((41+27*Math.Cos(.32*i-1.04*t))*Math.Min(1,r/65));
   using(var pen=new Pen(Color.FromArgb(a,255,144,135),.85f))g.DrawEllipse(pen,150-r,200-r,2*r,2*r);
  }
  g.TranslateTransform(150,200);g.RotateTransform((float)(16*t));
  using(var beam=new LinearGradientBrush(new Point(-118,0),new Point(118,0),Color.Transparent,Color.Transparent)){
   beam.WrapMode=WrapMode.TileFlipXY;
   beam.InterpolationColors=new ColorBlend{Positions=new float[]{0,.5f,1},Colors=new Color[]{Color.Transparent,Color.FromArgb(21,255,180,145),Color.Transparent}};
   g.FillRectangle(beam,-118,-300,236,600);
  }
  g.Restore(saved);g.DrawImage(logo,34,135,240,114);
  LabelAt(g,"H  U  B",150,261,18,"fff6ed",1,"Segoe UI Black");
  LabelAt(g,"−",670,12,18,hover==1?"ffffff":"baaeb1",1);
  if(!progress)LabelAt(g,"×",708,12,18,hover==2?"ffffff":"baaeb1",1);
  LabelAt(g,"COTERIA HUB",337,82,14,"ff475f",0,"Segoe UI Black");
  LabelAt(g,value>=100?"Готово":"Установка",335,108,32);
  LabelAt(g,"Версия "+version,337,363,13,"a28f96",0,"Segoe UI");
  if(!progress){
   LabelAt(g,"Папка установки",338,166,15);
   Box(g,340,199,356,49,9,hover==3?"b1374d":"553138");Box(g,341,200,354,47,8,"1d1518");
   using(var f=new Font("Segoe UI",12.5f,GraphicsUnit.Pixel))
   using(var brush=new SolidBrush(C("faf5f5")))
   using(var sf=new StringFormat()){sf.Trimming=StringTrimming.EllipsisPath;sf.LineAlignment=StringAlignment.Center;g.DrawString(folder,f,brush,new RectangleF(351,200,335,47),sf);}
   LabelAt(g,"Изменить…",698,167,13,hover==3?"ffffff":"ff6276",2);
   LabelAt(g,"По умолчанию",338,263,13,hover==4?"ffffff":"c5acb2");
   LabelAt(g,"Только для меня",698,263,13,"a9959b",2);
   Box(g,340,310,356,44,10,hover==5?"ff3751":"db1635");
   LabelAt(g,"Установить",518,321,15,"ffffff",1);
   return;
  }
  int step=value<10?0:value<92?1:value<100?2:3;
  string[] names={"Подготовка папки","Копирование файлов","Запуск приложения"};
  for(int i=0;i<3;i++){
   int y=171+39*i;
   LabelAt(g,names[i],337,y,15,i==step?"faf5f5":i<step?"c0afb4":"897a81");
   if(i<step)LabelAt(g,"✓",699,y-3,19,"39deae",2,"Segoe UI Symbol");
   if(i==step)LabelAt(g,((int)value)+"%",699,y-1,16,"ff475f",2);
  }
  float x=(float)(340+355*value/100);
  for(int i=0;i<89;i++){
   float h=(float)(4+(Math.Abs(Math.Sin(i*.44)*Math.Cos(i*.19))*.65+.35*Math.Abs(Math.Sin(i*3.93)))*58*(.3+.7*Math.Sin(i/88.0*Math.PI)));
   Box(g,340+i*4,315-h/2,2.6f,h,1.3f,341+i*4<x?"ff354f":"503039");
  }
  using(var b=new SolidBrush(C("ffe0df")))g.FillRectangle(b,x,283,1.5f,64);
 }
}

