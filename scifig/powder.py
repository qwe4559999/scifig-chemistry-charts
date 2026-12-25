"""One source of plotting defaults for XRD spectra and ITQ workbench simulations."""
from __future__ import annotations
import json, math
from pathlib import Path
from . import theme

def profile():
    return json.loads((theme.assets_root() / 'charts/02_stacked-spectra/powder_style.json').read_text(encoding='utf8'))

def ticks(lo,hi,target=7):
    base=10**math.floor(math.log10((hi-lo)/target))
    step=next(base*m for m in (1,2,2.5,5,10) if base*m>=(hi-lo)/target-1e-10)
    return [round(i*step,6) for i in range(math.ceil((lo-1e-8)/step),math.floor((hi+1e-8)/step)+1)]

def case_key(v):
    return f'p{v:.2f}'

def stack(source, series, bounds, *, metadata=None, theme_name=None, palette_name=None, column='broadened'):
    """series is an ordered mapping of CSV column to the unmodified intensity array."""
    cfg=profile()
    n=len(series)
    if not 1<=n<=12: raise ValueError('一次最多显示 12 条模拟曲线。')
    peak=max(abs(y) for data in series.values() for y in data)
    if not math.isfinite(peak) or peak<=0: raise ValueError('模拟谱里没有可绘制的正强度。')
    factor=1.0/peak
    xmin,xmax=bounds
    step=cfg['step_fraction']
    plots=[]
    for i,key in enumerate(series):
        c=cfg['stack_colors'][i]
        label='p = '+key[1:] if key.startswith('p') else key
        offset=i*step
        plots.append(dict(type='line',data='xrd',x='Angle',y=key,color=c,scale=factor,offset=offset,
                          label=label,link=key))
        plots.append(dict(type='text',xy=[round(xmax-.022*(xmax-xmin),6),round(offset+cfg['relative_label_y'],5)],
                          text=label,ha='right',va='bottom',size='legend',color='#111111',link=key,clip=True))
    xticks=ticks(xmin,xmax,8)
    minor=(xticks[1]-xticks[0])/2 if len(xticks)>1 else False
    meta={**(metadata or {}),'kind':'stack','column':column,'common_scale':factor,
          'keys':list(series),'scaling':'one common factor; additive offsets in plot units','step':step}
    return dict(chart='02_stacked-spectra',theme=theme_name or cfg['theme'],palette=palette_name or cfg['palette'],
        _note='ITQ-7 / ITQ-17 模拟谱，保留各谱相对强度。所有曲线共用一个显示倍率，纵向间距只影响展示。p 表示同向堆垛概率。',
        powder=meta,figure=dict(width_in=cfg['width_in'],height_in=round(max(cfg['height_in'],.65*n+1.45),3),dpi=cfg['dpi']),
        data=dict(xrd=dict(source=source)),
        panels=[dict(id='A',rect=[.098,.154,.86,.799],x=dict(label=cfg['x_label'],lim=[xmin,xmax],ticks=xticks,minor=minor,labelpad=4),
             y=dict(label=cfg['y_label'],lim=[-.075,round((n-1)*step+1.09,5)],ticks=[],labelpad=6),plots=plots)])

def overlay(sim, exp, sample, key, sim_xy, exp_xy, bounds, metadata=None):
    """Two unlike intensity units. Use explicit maxima on their common window, never infer a phase fraction."""
    cfg=profile()
    lo,hi=bounds
    plots=[]; factors={}; maxima={}
    for i,(k,csvkey,points,label) in enumerate([('experiment','counts',exp_xy,sample+' (exp.)'),('xrd',key,sim_xy,'p = '+key[1:]+' (sim.)')]):
        window=[(x,y) for x,y in points if lo-1e-8<=x<=hi+1e-8]
        if len(window)<3:raise ValueError('共同角度区间内的采样点太少。')
        mx=max(y for x,y in window)
        if mx<=0:raise ValueError('该角度范围内无正强度。')
        factors[k]=100./mx;maxima[k]=mx
        plots.append(dict(type='line',data=k,x='Angle',y=csvkey,color=cfg['overlay_colors'][i],
                          scale=factors[k],label=label,ls='-' if i==0 else '--'))
    return dict(chart='06_single-multi-spectrum',theme=cfg['theme'],palette=cfg['palette'],
        _note='实测与模拟的谱形对照。各自按所示窗口内的最高点归一至 100%，未校正角度、平滑、扣底或拟合。',
        powder={**(metadata or {}),'kind':'comparison','sample':sample,'key':key,'window':[lo,hi],
                'scaling':'separate window maxima (shape comparison only)','factors':factors,'maxima':maxima},
        style={'scale':1.0,'line':{'data':1.55}},figure=dict(width_in=cfg['width_in'],height_in=4.8,dpi=cfg['dpi']),
        data={'xrd':{'source':sim},'experiment':{'source':exp}},panels=[
          dict(id='A',rect=[.134,.162,.83,.798],x=dict(label=cfg['x_label'],lim=[lo,hi],ticks=ticks(lo,hi,9),labelpad=4),
               y=dict(label='Normalized intensity (%)',lim=[-3,120],ticks=[0,20,40,60,80,100],labelpad=5),
               plots=plots,legend=dict(loc='upper center',ncol=2,handlelength=2.1,borderaxespad=.42))])

