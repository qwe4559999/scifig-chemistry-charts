<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline';connect-src 'none';object-src 'none';img-src data:;base-uri 'none'">
<title>孔笼定位 · SOD</title>
<style>
:root{--ink:#172e46;--label:#4f667c;--soft:#f3f6fa;--line:#d9e3ea;--mint:#e5f4f0;--teal:#006c61;--si:#506694;--o:#d15a50;--pt:#cc810a;--purple:#665790;--paper:#fff;color:var(--ink);font:15px/1.55 "Segoe UI","Microsoft YaHei",sans-serif;background:#f4f7fa}
*{box-sizing:border-box}body,h1,h2,p{margin:0}button,input,select{font:inherit;color:inherit}button,select,a{touch-action:manipulation}button,select{cursor:pointer;border:1px solid var(--line);background:#fff;border-radius:6px;padding:7px 12px;font-weight:500;transition:background .14s,border-color .14s}
button:not(:disabled):hover,select:hover{border-color:#87b6b1;background:#f0f8f7;color:#00594e}
button:disabled{opacity:.46;cursor:default}button:focus-visible,select:focus-visible,summary:focus-visible,a:focus-visible,canvas:focus-visible{outline:3px solid #3eb4ae;outline-offset:3px}
[hidden]{display:none!important}
strong,h1,h2,b{font-weight:650}a{color:var(--teal);text-decoration:none}a:hover{text-decoration:underline}
button.main{background:var(--teal);color:white;border-color:var(--teal);font-weight:600}
button.main:hover:not(:disabled){color:white;background:#00554d}
header{background:#fff;border-bottom:1px solid var(--line)}
.bar,.file,.tools,.legend,.row,.readings,.tag,.modes,.toggle,.top,.downloads,.note,summary{display:flex;align-items:center;gap:10px}
.bar,.layout{width:min(100% - 52px,1664px);margin:auto}
.bar{min-height:76px;justify-content:space-between;gap:24px}
.brand{display:flex;align-items:center;gap:11px;white-space:nowrap}
.brand svg{flex:none;width:37px;height:39px}
h1{font-size:22px;letter-spacing:-.5px}
h1 span{color:var(--teal);margin-right:7px}
.file{min-width:0;flex-grow:1;margin-right:auto;padding-left:20px;border-left:1px solid var(--line);font-size:14px;color:var(--label)}
#fname{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tools{font-size:14px;flex-shrink:0;flex-wrap:wrap}
.layout{padding-bottom:22px}
.readings{gap:23px;padding:17px 0;color:var(--label);flex-wrap:wrap;font-size:14px}
.readings b{color:var(--ink);font-size:20px;font-variant-numeric:tabular-nums;margin-right:6px}
.readings .foot{font-size:13px;color:var(--label);margin-left:auto}
#err{background:#fff5e4;padding:10px 15px;color:#863d10;margin:8px 0}
.workspace{background:white;display:grid;grid-template-columns:clamp(258px,22%,352px) minmax(0,1fr) clamp(303px,25%,385px);border:1px solid var(--line);border-radius:12px;overflow:hidden}
.left,.right{padding:20px;min-width:0}
.left{border-right:1px solid var(--line)}
.right{border-left:1px solid var(--line)}
h2{font-size:17px}
small,.small{font-size:13px;color:var(--label)}
.top{justify-content:space-between;margin-bottom:11px;flex-wrap:wrap;gap:6px}
.map{width:100%;height:auto;aspect-ratio:1.414;display:block;margin:5px auto;background:#f5f8fb;border-radius:7px;touch-action:manipulation;cursor:crosshair}
.topline{color:var(--label);font-size:12px;display:flex;align-items:center;justify-content:space-between;gap:12px;margin:9px 0 18px}
#sel{width:100%;font-size:14px}
.thead{display:flex;justify-content:space-between;margin:0 5px 9px;font-size:13px;color:var(--label)}
#clist{max-height:318px;overflow:auto}
.crow{display:block;text-align:left;border:1px solid transparent;border-top-color:var(--line);border-radius:0;width:100%;padding:10px 10px 10px 9px;font-size:14px}
.crow b{display:flex;align-items:center;gap:8px}
.crow[aria-pressed=true]{border-color:transparent;background:var(--mint);color:var(--teal);box-shadow:inset 3px 0 var(--teal)}
#clist .coords{font-size:13px;letter-spacing:.35px;display:block;font-variant-numeric:tabular-nums;color:var(--label);margin-top:2px;word-spacing:5px}
.ptmark{font-size:12px;color:#8c5303;background:#fff1ce;border-radius:4px;padding:0 6px;font-weight:600}
.center{min-width:0;position:relative;display:flex;flex-direction:column}
.center .row{justify-content:space-between;flex-wrap:wrap;padding:18px 20px 6px;gap:8px}
.modes{gap:4px;flex-wrap:wrap}
.modes button{padding:6px 9px;border:1px solid transparent;font-size:14px;color:var(--label)}
.modes button[aria-pressed=true]{color:var(--teal);background:var(--mint);font-weight:650}
#reset{font-size:13px;padding:6px 10px}
.canvaswrap{position:relative;isolation:isolate;flex:1 1 0;min-height:clamp(372px,34vw,680px);overflow:hidden;background:radial-gradient(ellipse closest-side,#f3f7fb,#fff 95%)}
#scene{width:100%;height:100%;position:absolute;inset:0;touch-action:none;cursor:grab}
#scene:active{cursor:grabbing}
.zoom{position:absolute;bottom:8px;right:14px;display:flex;flex-direction:column;gap:4px}
.zoom button{font-size:20px;width:32px;height:32px;display:grid;place-content:center;padding:0}
#measurebox{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px 12px;color:var(--label);font-size:13px;padding:4px 8px}
#spans{display:flex;flex-wrap:wrap;justify-content:center;gap:6px}
#spans button{font-size:13px;line-height:1.32;padding:4px 10px}
#spans button span{display:block;font-size:12px}
#spans button[aria-pressed=true]{background:#eaf5f4;border-color:var(--teal);color:var(--teal)}
#focus{font-weight:650;font-size:18px;line-height:1.42;text-align:center;padding:6px 10px 2px}
#message{font-size:13px;min-height:24px;line-height:1.5;color:var(--label);text-align:center;padding:2px 14px 8px}
.legend{font-size:13px;justify-content:center;flex-wrap:wrap;gap:8px 16px;padding:11px 12px 17px;color:var(--label)}
.legend i,.ptdot{display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--col);margin-right:5px}
.legend .chosen{border-radius:2px;height:4px;width:18px;vertical-align:middle}
.toggle{gap:4px;cursor:pointer}
.toggle input{accent-color:var(--teal)}
.sub{font-size:13px;color:var(--label);margin:15px 0 7px}
.tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.tiles button{font:600 13px/1.35 "Segoe UI",sans-serif;text-align:center;padding:7px 1px 6px;color:#263d52;min-height:50px}
.tiles span{font:normal 11px/1.4 "Microsoft YaHei",sans-serif;display:block;color:var(--label);margin-top:1px}
.tiles .pt span{color:#8e5300;font-weight:600}
.tiles button[aria-pressed=true]{background:var(--mint);border-color:var(--teal);color:var(--teal)}
.tileline{display:flex;align-items:center;gap:8px}
#ptfind{font-size:13px;color:var(--teal);padding:5px 9px}
.data{border-top:1px solid var(--line);margin-top:17px;padding-top:15px}
.data .top{margin-bottom:6px}
#ringhead{font-size:16px}
#state{font-size:12px;color:var(--label)}
#rxyz{display:block;white-space:pre-wrap;font-size:14px;font-variant-numeric:tabular-nums;margin-top:3px}
#order{font-size:14px;line-height:1.72;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
#order>span{display:inline-block;white-space:nowrap}#near span{display:inline-block;white-space:nowrap;margin-right:9px}#near b{display:block}#order .oxy{color:#b6453d}
#order .sil{color:#415783;font-weight:650}
#order .sep{margin:0 2px;color:#718498}
#near{margin-top:10px;color:#834c04;font-size:13px;line-height:1.72}
#near b{margin-right:8px}
#relation{font-size:13px;line-height:1.5;color:#425a71;margin-top:12px}
#more{font-size:13px;width:100%}
.under{display:flex;justify-content:space-between;gap:14px;padding:16px 0 5px;align-items:baseline;flex-wrap:wrap}
.downloads{gap:6px 16px;flex-wrap:wrap;font-size:14px}
.downloads button{background:none;padding:2px 1px;border:none;border-radius:0;color:var(--teal);font-weight:600}
.note{color:#52657a;align-items:flex-start;font-size:13px;gap:6px}
details{margin-top:10px;max-width:1030px;font-size:14px}
summary{cursor:pointer;color:var(--teal);width:max-content}
summary::before{content:'+'}details[open] summary::before{content:'−'}
details p{margin-top:10px;color:#455e70}
@media(min-width:1500px){.left,.right{padding:24px}.tiles button{font-size:14px}.tiles span{font-size:12px}}
@media(max-width:1170px){.bar,.layout{width:calc(100% - 32px)}.workspace{grid-template-columns:244px minmax(0,1fr) 283px}.left,.right{padding:15px}.center .row{padding:13px 12px 0}.modes button{padding-inline:8px}.file{padding-left:12px}.bar{gap:16px}.tools{gap:6px}.tools button,.tools select{padding:6px 9px}.readings{gap:14px}.readings .foot{display:none}}
@media(max-width:974px){.workspace{grid-template-columns:260px minmax(0,1fr)}.right{border-left:none;border-top:1px solid var(--line);grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px}.data{border:none;border-left:1px solid var(--line);padding:0 0 0 22px;margin:0}.file{display:none}.bar{min-height:63px}.canvaswrap{min-height:315px}}
@media(max-width:699px){.bar,.layout{width:calc(100% - 22px)}.bar{flex-wrap:wrap;gap:10px;padding:12px 0}.brand svg{width:30px;height:32px}h1{font-size:19px}.tools{width:100%;font-size:13px}.tools button,.tools select{padding:7px 9px}.tools .main{margin-left:auto}.readings{font-size:12px;gap:4px 14px;padding:10px 0}.readings b{font-size:16px;margin-right:4px}.workspace{display:flex;flex-direction:column}.center{order:0}.left{order:1;border:none;border-top:1px solid var(--line)}.right{order:2;display:block}.canvaswrap{min-height:clamp(253px,88vw,407px)}.map{max-width:315px}.leftarea{display:grid;grid-template-columns:1fr 1fr;gap:10px}.topline{margin:6px 0;display:block}#clist{max-height:240px}.crow{padding:7px 6px}#clist .coords{font-size:11px;word-spacing:2px;letter-spacing:0}.thead{font-size:12px}.data{border:none;border-top:1px solid var(--line);margin-top:15px;padding:15px 0 0}.modes button{font-size:13px;padding:5px 7px}.legend{padding:7px 8px 13px;gap:6px 11px}.zoom{right:6px}#focus{font-size:16px}.downloads{font-size:13px;gap:8px 13px}.under{gap:8px}}
@media(max-width:467px){.center .row{justify-content:center;gap:4px}.center .row #reset{padding:4px 6px;font-size:12px}.modes button{font-size:13px;padding:6px 8px}}
@media(max-width:435px){.readings{display:grid;grid-template-columns:1fr 1fr}.leftarea{display:block}.topline{display:flex}.map{max-width:270px}#clist{display:grid;grid-template-columns:1fr 1fr}.tools{font-size:12px}.tools button,.tools select{padding:8px 6px}.bar .file{display:block;margin-left:auto;max-width:38%;text-align:right;border:0;font-size:12px;padding:0}.center .row{padding-inline:8px}.center .row #reset{padding:5px 6px}.modes{gap:0}.left,.right{padding:13px}}
</style>
</head><body>
<header><div class="bar">
<div class="brand"><svg viewBox="0 0 42 44" aria-hidden="true" fill="none" stroke="#006f65" stroke-width="2.2" stroke-linejoin="round"><path d="M21 2 39 12V32L21 42 3 32V12Z M3 12 13 17V27L3 32M39 12 29 17V27L39 32M13 17 21 12 29 17M13 27 21 32 29 27M21 12V2M21 32V42"/><circle cx="21" cy="22" r="4" fill="#e4a12c" stroke="none"/></svg><h1><span>SOD</span>孔笼定位</h1></div>
<div class="file"><span id="fname">@@NAME@@</span></div>
<div class="tools"><select id="period" aria-label="周期方向"><option value="ab">片层 · a、b 周期</option><option value="abc">体相 · a、b、c 周期</option></select><button id="sample">载入示例</button><button id="open" class="main">打开结构</button><input id="source" type="file" hidden></div>
</div></header>
<main class="layout">
<div id="err" role="alert" hidden></div>
<div class="readings" id="stats"></div>
<div class="workspace">
<section class="left">
 <div class="top"><h2>笼在晶胞中的位置</h2><small>沿 c 轴</small></div>
 <div class="leftarea"><div><canvas id="map" class="map" aria-label="周期俯视图。也可使用下方笼列表切换。"></canvas>
 <div class="topline"><span>b →　a ↓</span><span>按周期平移显示</span></div></div>
 <div><div class="thead"><span>笼编号</span><span>中心分数坐标 a / b / c</span></div><div id="clist"></div></div></div>
</section>
<section class="center">
 <div class="row"><div class="modes"><button id="whole">整个笼</button><button id="ring">仅看环</button><button id="measure">环口量距</button><button id="pair" disabled>相邻双笼</button></div><button id="reset">正对环面</button></div>
 <div class="canvaswrap"><canvas id="scene" tabindex="0" aria-label="三维模型，可拖动旋转或按方向键。滚轮或加减按钮缩放。"></canvas><div class="zoom"><button id="in" aria-label="放大">+</button><button id="out" aria-label="缩小">−</button></div></div>
 <div id="measurebox" hidden><div id="spans"></div><label class="toggle"><input type="checkbox" id="envelope" checked>氧球半径 1.35 Å</label></div><div id="focus" aria-live="polite"></div><div id="message"></div>
 <div class="legend"><span><i style="--col:var(--si)"></i>Si</span><span><i style="--col:var(--o)"></i>O</span><span id="ptkey"><i style="--col:var(--pt)"></i>Pt</span><span><i class="chosen" style="--col:var(--teal)"></i>当前环面</span><label class="toggle"><input id="numbers" type="checkbox">环上编号</label></div>
</section>
<section class="right">
 <div>
 <div class="top"><h2>环面与相邻笼</h2><button id="ptfind">定位 Pt</button></div>
 <div id="facet"></div>
 </div>
 <div class="data"><div class="top"><b id="ringhead"></b><span id="state"></span></div><span class="small">环心分数坐标 a / b / c</span><div id="rxyz"></div>
 <div class="sub">环上原子顺序</div><div id="order"></div><div id="near"></div><div id="relation"></div></div>
</section>
</div>
<div class="under"><div class="downloads"><span>导出</span><button id="savecif">当前笼 CIF</button><button data-out="笼中心">笼中心表</button><button data-out="环面">环面表</button><button data-out="共享关系">共享关系表</button><button data-out="环口量距">环口量距表</button></div>
<div class="note">共享环面只表示骨架拓扑相邻，分子能否通过还需另算。</div></div>
<details><summary>识别范围与坐标说明</summary>
<p>支持正交、显式列出全部原子的 P1 CIF 和带元素名的 POSCAR / VASP。二维片层（以 c 为法向）可选 a、b 周期，体相结构选 a、b、c 三维周期。可读取纯硅氧骨架及可选的 Pt、C、H、Cl、N，不对含 Al 的框架和部分占位作推断。模型只在当前浏览器读取。</p>
<p>以 1.90 Å 为 Si–O 截断，两个 Si 共用的桥氧构成一条边。按周期平移去重，寻找无弦四元环、六元环与截角八面体骨架。一个 SOD 笼含 24 个 Si、36 个桥氧，围成 6 个四元环和 8 个六元环。只计算识别出的完整笼。只有与 Pt 距离小于 2.30 Å 的四个 O 全部位于同一个六元环时才给它标记 Pt。</p>
<p>中心取跨边界展开后各 Si 顶点的几何平均，再回卷到原晶胞。俯视图平移了原点以减少重叠，坐标栏保留原坐标。方括号表示沿 a、b、c 的整晶胞平移。4R 和 6R 分别标记四元环和六元环。每个环的编号仅对当前输入和设置有效。一个环仅匹配到一个笼不表示该环对外开放。</p>
<p>「环口量距」按闭环顺序取相对的两个桥氧，显示它们的三维核间距。半透明圆按氧半径 1.35 Å 画出。该取值参考<a href="https://europe.iza-structure.org/IZA-SC/DatabaseHelp_Structures.html" rel="noopener noreferrer" target="_blank">国际沸石协会的结构说明</a>。两个氧球之间的名义间距只扣除两侧氧半径，未计其余原子、Pt 等遮挡，也未做探针可达性计算。</p>
<p>当前笼 CIF 是保留实际原子相对坐标的孤立局部，整体平移到加有空白的展示盒中，未补端基，不能直接当成独立弛豫后的计算模型。CSV 保留原始位点名和周期平移。</p>
</details>
</main>
<script id="original" type="text/plain" data-name="@@NAME@@" data-period="@@PERIOD@@">@@MODEL@@</script>
<script>
@@LIB@@
@@IO@@
@@APP@@
</script>
</body></html>

