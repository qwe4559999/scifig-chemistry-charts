"""Artist-bound picking and appearance. Picking coordinates are figure fractions measured from top left."""
from __future__ import annotations
import math
import numpy as np
from matplotlib.lines import Line2D
from matplotlib.patches import Patch
from matplotlib.collections import PolyCollection
from matplotlib.text import Annotation,Text
from matplotlib.image import AxesImage
from matplotlib.transforms import ScaledTranslation
from matplotlib.ticker import MultipleLocator,NullLocator
from matplotlib.path import Path as MPath
from matplotlib.colors import to_hex

def identify(spec):
    """Mark the render copy before filtering, so hiding a plot never shifts another object's address."""
    for i,p in enumerate(spec.get('panels',[])):
        prefix=f'p{i}'
        for key,q in [(prefix,p),*((f'{prefix}:sub{j}',s) for j,s in enumerate(p.get('subpanels',[]))),
                      (prefix+':inset',p.get('inset') or {})]:
            for j,pl in enumerate(q.get('plots',[])):
                pl['_edit_id']=f'{key}:plot:{j}'
                pl['_edit_order']=j

def style_text(t,cfg,fig):
    if 'color' in cfg:t.set_color(cfg['color'])
    if 'weight' in cfg:t.set_fontweight(cfg['weight'])
    if 'family' in cfg:t.set_fontfamily(cfg['family'])
    if 'italic' in cfg:t.set_fontstyle('italic' if cfg['italic'] else 'normal')
    if 'rotation' in cfg:t.set_rotation(cfg['rotation'])
    if 'ha' in cfg:t.set_ha(cfg['ha'])
    if 'va' in cfg:t.set_va(cfg['va'])
    if 'alpha' in cfg:t.set_alpha(cfg['alpha'])
    if 'bbox' in cfg:t.set_bbox(cfg['bbox'] or None)
    dx=cfg.get('dx_pt',0);dy=cfg.get('dy_pt',0)
    if dx or dy:
        t.set_transform(t.get_transform()+ScaledTranslation(dx/72,dy/72,fig.dpi_scale_trans))
    if cfg.get('visible') is False:t.set_visible(False)
    return t

def apply_axis(ax,cfg,dim,th):
    a=ax.xaxis if dim=='x' else ax.yaxis
    size=cfg.get('labelsize')
    if size: a.label.set_fontsize(size)
    style_text(a.label,{k[6:]:v for k,v in cfg.items() if k.startswith('label_')},ax.figure)
    opts={'tick_size':'labelsize','tick_width':'width','tick_length':'length','tick_color':'color','tick_labelcolor':'labelcolor',
          'tick_pad':'pad','direction':'direction','tick_angle':'labelrotation'}
    tick={name:cfg[key] for key,name in opts.items() if key in cfg}
    if 'tick_labels' in cfg:tick['labelbottom' if dim=='x' else 'labelleft']=cfg['tick_labels']
    if tick:ax.tick_params(axis=dim,which='major',**tick)
    if cfg.get('direction'):ax.tick_params(axis=dim,which='minor',direction=cfg['direction'])
    if cfg.get('tick_color'):ax.tick_params(axis=dim,which='minor',color=cfg['tick_color'])
    if cfg.get('minor') is False:a.set_minor_locator(NullLocator())
    if cfg.get('tick_step') and not cfg.get('ticks') and cfg.get('scale')!='log':
        step=float(cfg['tick_step']);span=abs(a.get_view_interval()[1]-a.get_view_interval()[0])
        if step<=0 or span/step>500:raise ValueError('主刻度间隔过小，请减少刻度数量。')
        a.set_major_locator(MultipleLocator(step))
    if cfg.get('tick_family') or cfg.get('tick_weight'):
        for t in a.get_ticklabels():
            if cfg.get('tick_family'): t.set_fontfamily(cfg['tick_family'])
            if cfg.get('tick_weight'): t.set_fontweight(cfg['tick_weight'])
    # Matplotlib expands view limits when set_ticks is called. Keep the user-entered end points.
    if cfg.get('lim') and cfg.get('strict_range'):
        (ax.set_xlim if dim=='x' else ax.set_ylim)(cfg['lim'])

def finish_panel(panel,axes,rect,fig,start_text,th):
    if not axes:return
    for a in axes:
        if 'facecolor' in panel:a.set_facecolor(panel['facecolor'])
        for key,s in a.spines.items():
            if 'frame_color' in panel and not (panel.get('subpanels') and key=='bottom' and a is not axes[-1]):
                s.set_color(panel['frame_color'])
            if 'frame_lw' in panel and not panel.get('subpanels'):s.set_linewidth(panel['frame_lw'])
            if panel.get('spine_visibility',{}).get(key) is False:s.set_visible(False)
    for t in fig.texts[start_text:]:
        for k in ('x','y'):
            c=panel.get(k,{})
            if c.get('label') and t.get_text()==c['label']:
                if c.get('labelsize'):t.set_fontsize(c['labelsize'])
                style_text(t,{n[6:]:v for n,v in c.items() if n.startswith('label_')},fig)
                if c.get('hide'):t.set_visible(False)
                t._studio_axis=k
    lt=panel.get('letter')
    if isinstance(lt,dict):
        candidates=fig.texts[start_text:]+list(axes[0].texts)
        for t in reversed(candidates):
            if t.get_text()==lt.get('text') and not hasattr(t,'_edit_id'):
                style_text(t,lt,fig);break
    title=panel.get('title')
    if isinstance(title,str):title={'text':title}
    if title and title.get('text') and title.get('visible',True):
        x=rect[0]+rect[2]*title.get('x',.5)
        y=rect[1]+rect[3]*title.get('y',1.025)
        t=fig.text(x,y,title['text'],ha='center',va='bottom',fontsize=title.get('size',th['size']['label']),fontweight=th['font']['weight'])
        style_text(t,title,fig);t._studio_title=True
    if panel.get('visible') is False:
        for ax in axes:ax.set_visible(False)
        for t in fig.texts[start_text:]:t.set_visible(False)

def bind_artists(ax,pl,before):
    for a in ax.get_children():
        if id(a) in before:continue
        if '_edit_id' in pl:a._edit_id=pl['_edit_id']
        if isinstance(a,Text) and not isinstance(a,Annotation) and pl.get('type')=='text':
            style_text(a,{k:v for k,v in pl.items() if k!='bbox'},ax.figure)
        if pl.get('type') in ('hline','vline','comb','bar','bar_stacked','line_marker','scatter','marker','arrow') and 'alpha' in pl:
            a.set_alpha(pl['alpha'])
        if pl.get('type')=='comb' and isinstance(a,Line2D) and 'ls' in pl:a.set_linestyle(pl['ls'])
        if pl.get('type')=='fill' and isinstance(a,Line2D) and 'ls' in pl:a.set_linestyle(pl['ls'])
        if pl.get('type')=='arrow' and isinstance(a,Annotation):
            if a.arrow_patch and 'ls' in pl:a.arrow_patch.set_linestyle(pl['ls'])
            if a.arrow_patch and 'alpha' in pl:a.arrow_patch.set_alpha(pl['alpha'])

def geometry(fig,renderer,maps,handles,spec):
    """Use actual display-space artists for click targets, including segmented axes and nested plots."""
    fw,fh=fig.canvas.get_width_height()
    dims=np.array([float(fw),float(fh)])
    items={};areas={};colors={}
    def rect(b):
        return [round(b.x0/fw,6),round(1-b.y1/fh,6),round(b.x1/fw,6),round(1-b.y0/fh,6)]
    def add(key,o):
        items.setdefault(key,[]).append(o)
    def box(key,t,zone=None,area=None):
        if not t.get_visible():return
        if isinstance(t,Text) and not t.get_text().strip():return
        b=rect(t.get_window_extent(renderer))
        if all(math.isfinite(v) for v in b) and b[2]>b[0] and b[3]>b[1]:
            add(key,dict(box=b,zone=zone,area=area))
    def curve(key,path,trans,area,closed=False,zone=None):
        # Preserve path breaks. Simplification applies only to the pointer target, never to the figure or exported CSV.
        verts=path.transformed(trans)
        if len(verts.vertices)>90:verts=verts.cleaned(remove_nans=True,simplify=True,curves=False)
        v=verts.vertices
        if not len(v):return
        codes=verts.codes
        if codes is None and np.isfinite(v).all():
            norm=v/dims;norm[:,1]=1.-norm[:,1]
            add(key,dict(path=norm.round(6).ravel().tolist(),area=area,closed=closed,zone=zone));return
        pts=[]
        for j,(x,y) in enumerate(v):
            ch=codes[j] if codes is not None else MPath.LINETO
            if ch==MPath.MOVETO or ch==MPath.STOP or not math.isfinite(x+y):
                if pts:add(key,dict(path=pts,area=area,closed=closed,zone=zone))
                pts=[]
                if ch==MPath.STOP:break
            if ch!=MPath.CLOSEPOLY and math.isfinite(x+y):pts.extend((round(x/fw,6),round(1-y/fh,6)))
        if pts:add(key,dict(path=pts,area=area,closed=closed,zone=zone))
    for i,info in enumerate(maps):
        prefix=f'p{i}';panel=spec['panels'][i]
        if panel.get('visible') is False:continue
        axes=list(info['main_axes'])+list(info['secondary_axes'])
        ins=info.get('inset_ax')
        if ins is not None:axes.append(ins)
        for j,ax in enumerate(axes):
            if not ax.get_visible():continue
            area=prefix+':area:'+str(j);b=rect(ax.bbox)
            si=next((s for s,a in info['subpanel_ax'].items() if a is ax),None)
            areas[area]=dict(box=b,x=list(map(float,ax.get_xlim())),y=list(map(float,ax.get_ylim())),
                             xscale=ax.get_xscale(),yscale=ax.get_yscale(),sub=si,seg=j,pi=i,inset=ax is ins)
            if info['kind']=='montage':
                tile=f'{prefix}:tile:{j}';add(tile,dict(box=b,area=area,zone='tile'))
                for t in [*ax.texts,*ax.lines]:
                    if hasattr(t,'_tile_kind'):box(tile+':'+t._tile_kind,t,'tile-label',area)
                continue
            if ax is ins:add(prefix+':inset',dict(box=b,area=area,zone='inset'))
            else:
                for dim,a in [('x',ax.xaxis),('y',ax.yaxis)]:
                    if not a.get_visible():continue
                    axid=prefix+':'+dim
                    if ax in info['secondary_axes']:
                        keys=list(panel.get('axes',{}))
                        n=info['secondary_axes'].index(ax)
                        if n>=len(keys) or keys[n][0]!=dim:continue
                        axid=prefix+':aux:'+keys[n]
                    box(axid,a.label,'label',area)
                    for t in a.get_ticklabels():box(axid,t,'tick',area)
                for side,sp in ax.spines.items():
                    if sp.get_visible():
                        border=rect(sp.get_window_extent(renderer))
                        if all(math.isfinite(q) for q in border):
                            add(prefix+':'+('x' if side in ('bottom','top') else 'y'),dict(box=border,area=area,zone='spine'))
            for art in ax.get_children():
                k=getattr(art,'_edit_id',None)
                if not k or not art.get_visible():continue
                if isinstance(art,Line2D):
                    colors[k]=to_hex(art.get_color())
                    curve(k,art.get_path(),art.get_transform(),area)
                elif isinstance(art,Annotation):
                    pts=ax.transData.transform([art.xy,art.xyann])/dims
                    pts[:,1]=1-pts[:,1]
                    add(k,dict(path=pts.round(6).ravel().tolist(),area=area,zone='arrow'))
                elif isinstance(art,Text):box(k,art,'text',area)
                elif isinstance(art,PolyCollection):
                    for pp in art.get_paths():curve(k,pp,art.get_transform(),area,True)
                elif isinstance(art,Patch):
                    curve(k,art.get_path(),art.get_transform(),area,True)
                elif isinstance(art,AxesImage) and getattr(art,'_fill_vertices',None) is not None:
                    x,y,bv=art._fill_vertices
                    vals=np.full_like(y,bv) if np.isscalar(bv) else np.asarray(bv)
                    xy=np.vstack((np.column_stack((x,y)),np.column_stack((x,vals))[::-1]))
                    curve(k,MPath(xy),ax.transData,area,True)
        for t in fig.texts:
            if getattr(t,'_studio_panel',-1)!=i:continue
            if hasattr(t,'_studio_axis'):box(prefix+':'+t._studio_axis,t,'label')
            if hasattr(t,'_studio_title'):box(prefix+':title',t,'title')
    for h in handles['items']:
        if (h['visible'] and h['id'] not in items and h['kind'] in ('legend','letter','sample_label','text') and
                spec['panels'][h['panel_index']].get('visible') is not False):
            add(h['id'],{'box':h['bbox_norm'],'zone':h['kind']})
    return dict(items=items,areas=areas,colors=colors)

