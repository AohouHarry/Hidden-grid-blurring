// Shared pixel-space editor. All rectangles are top-left, half-open; pixels are
// opaque BGRA on little-endian machines. The frozen display is borrowed, never
// passed to a clipboard API. Only yg_verified() exposes the cropped result.
#ifndef YINGE_EDITOR_H
#define YINGE_EDITOR_H
#include <stdint.h>
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

typedef struct { int x,y,r,b; } YGRect;
typedef bool (*YGFill)(uint8_t *,size_t);
typedef struct { YGRect area; int cols; uint8_t *noise; bool solid; } YGMark;
enum { YG_RANDOM, YG_SOLID, YG_UNDO, YG_RESET, YG_CANCEL, YG_COPY, YG_BUTTONS };
enum { YG_LIMIT=256 };
typedef struct {
    const uint32_t *source;
    uint32_t *crop;
    int w,h,block,pad;
    double scale;
    YGRect selection, draft;
    int x0,y0,count,total;
    bool dragging,solid;
    YGMark marks[YG_LIMIT];
    YGFill random;
} YGEditor;
static const uint32_t yg_colors[8]={
    0xff42348f,0xff5544b9,0xff6854df,0xff806bed,0xff967ff2,0xffae9bfc,0xffc3b8ff,0xffdcd5ff
};
static int yg_min(int a,int b){return a<b?a:b;}
static int yg_max(int a,int b){return a>b?a:b;}
static int yg_clamp(int n,int lo,int hi){return yg_max(lo,yg_min(n,hi));}
static int yg_w(YGRect a){return a.r-a.x;}
static int yg_h(YGRect a){return a.b-a.y;}
static bool yg_inside(YGRect a,int x,int y){return x>=a.x&&y>=a.y&&x<a.r&&y<a.b;}
static int yg_px(const YGEditor *e,int n){return (int)(n*e->scale+.5);}
static bool yg_valid_size(int w,int h) {
    return w>0&&h>0&&w<=32768&&h<=32768&&(uint64_t)w*h<=64000000;
}
static void yg_init(YGEditor *e,const uint32_t *src,int w,int h,double scale,YGFill random){
    memset(e,0,sizeof(*e));
    e->source=src;e->w=w;e->h=h;e->scale=scale;e->random=random;
    e->block=yg_max(4,yg_px(e,10));e->pad=yg_max(2,yg_px(e,4));
}
static void yg_trim(YGEditor *e) {
    while(e->total>e->count)free(e->marks[--e->total].noise);
}
static void yg_reset(YGEditor *e) {
    e->count=0;yg_trim(e);
    free(e->crop);e->crop=NULL;e->dragging=false;
    e->selection=e->draft=(YGRect){0};
}
static YGRect yg_screen(const YGEditor *e){return (YGRect){0,0,e->w,e->h};}
static void yg_begin(YGEditor *e,int x,int y){
    YGRect limits=e->crop?e->selection:yg_screen(e);
    if(!yg_inside(limits,x,y))return;
    e->x0=x;e->y0=y;e->dragging=true;
    e->draft=(YGRect){x,y,x,y};
}
static void yg_move(YGEditor *e,int x,int y,bool row){
    if(!e->dragging)return;
    YGRect a=e->crop?e->selection:yg_screen(e);
    int p=e->crop?e->pad:0;
    e->draft=(YGRect){
        yg_clamp(yg_min(x,e->x0)-p,a.x,a.r),yg_clamp(yg_min(y,e->y0)-p,a.y,a.b),
        yg_clamp(yg_max(x,e->x0)+p,a.x,a.r),yg_clamp(yg_max(y,e->y0)+p,a.y,a.b)};
    if(!e->crop&&e->draft.r==a.r-1)e->draft.r=a.r;
    if(!e->crop&&e->draft.b==a.b-1)e->draft.b=a.b;
    if(e->crop&&row){e->draft.x=a.x;e->draft.r=a.r;}
}
static void yg_paint_mark(const YGEditor *e,const YGMark *m){
    YGRect a=m->area,s=e->selection;
    for(int y=a.y;y<a.b;y++){
        uint32_t *dst=e->crop+(size_t)(y-s.y)*yg_w(s)+(a.x-s.x);
        int offset=(y-a.y)/e->block*m->cols;
        for(int x=0;x<yg_w(a);x++)dst[x]=m->solid?0xff16171b:yg_colors[m->noise[offset+x/e->block]&7];
    }
}
static void yg_repaint(YGEditor *e) {
    YGRect s=e->selection;
    for(int y=0;y<yg_h(s);y++){
        const uint32_t *src=e->source+(size_t)(s.y+y)*e->w+s.x;
        uint32_t *dst=e->crop+(size_t)y*yg_w(s);
        for(int x=0;x<yg_w(s);x++)dst[x]=src[x]|0xff000000u;
    }
    for(int i=0;i<e->count;i++)yg_paint_mark(e,&e->marks[i]);
}
static bool yg_commit(YGEditor *e,int x,int y,bool row){
    if(!e->dragging)return true;
    yg_move(e,x,y,row);e->dragging=false;
    YGRect a=e->draft;
    if((x==e->x0&&y==e->y0)||yg_w(a)<1||yg_h(a)<1)return true;
    if(!e->crop){
        if(yg_w(a)<3||yg_h(a)<3)return true;
        e->crop=malloc((size_t)yg_w(a)*yg_h(a)*sizeof(uint32_t));
        if(!e->crop)return false;
        e->selection=a;yg_repaint(e);
        return true;
    }
    if(e->count==YG_LIMIT)return false;
    YGMark m={a,(yg_w(a)+e->block-1)/e->block,NULL,e->solid};
    if(!m.solid){
        size_t n=(size_t)m.cols*((yg_h(a)+e->block-1)/e->block);
        m.noise=malloc(n);
        if(!m.noise||!e->random(m.noise,n)){free(m.noise);return false;}
    }
    yg_trim(e);e->marks[e->count++]=m;e->total=e->count;
    yg_paint_mark(e,&m);
    return true;
}
static void yg_undo(YGEditor *e,bool redo){
    if(e->dragging||!e->crop)return;
    if(redo&&e->count<e->total)e->count++;
    else if(!redo&&e->count)e->count--;
    else return;
    yg_repaint(e);
}
// Verify the topmost expected color of every covered pixel independently,
// in small strips. Alpha is part of the comparison. Refuse an unmarked crop.
static const uint32_t *yg_verified(const YGEditor *e) {
    if(!e->crop||!e->count||e->dragging)return NULL;
    YGRect s=e->selection;
    int w=yg_w(s);
    uint32_t *check=calloc((size_t)w*32,4);
    if(!check)return NULL;
    for(int top=s.y;top<s.b;top+=32){
        int bottom=yg_min(s.b,top+32);
        size_t n=(size_t)w*(bottom-top);
        memset(check,0,n*4);
        for(int k=0;k<e->count;k++){
            const YGMark *m=&e->marks[k];YGRect a=m->area;
            if(a.x<s.x||a.y<s.y||a.r>s.r||a.b>s.b||yg_w(a)<1||yg_h(a)<1){free(check);return NULL;}
            for(int y=yg_max(a.y,top);y<yg_min(a.b,bottom);y++){
                int row=(y-a.y)/e->block;
                for(int col=0,x=a.x;x<a.r;col++,x+=e->block){
                    uint32_t v=m->solid?0xff16171b:yg_colors[m->noise[row*m->cols+col]&7];
                    for(int j=x;j<yg_min(a.r,x+e->block);j++)check[(y-top)*w+j-s.x]=v;
                }
            }
        }
        const uint32_t *src=e->crop+(size_t)w*(top-s.y);
        for(size_t i=0;i<n;i++)if(check[i]&&check[i]!=src[i]){free(check);return NULL;}
    }
    free(check);return e->crop;
}
// Windows CF_DIB uses bottom-up rows. Only write a verified, tightly packed
// image to a destination of exactly the requested length.
#if defined(_WIN32) || defined(YG_TEST_DIB)
static bool yg_dib(const YGEditor *e,uint32_t *dst,size_t bytes) {
    int w=yg_w(e->selection),h=yg_h(e->selection);
    if(!dst||bytes!=(size_t)w*h*4)return false;
    const uint32_t *pix=yg_verified(e);
    if(!pix)return false;
    for(int y=0;y<h;y++)memcpy(dst+(size_t)(h-1-y)*w,pix+(size_t)y*w,w*4);
    return true;
}
#endif
// Toolbar is below or above the crop. A full-screen crop puts it inside
// the lower edge. The toolbar never becomes part of the bitmap.
static YGRect yg_bar(const YGEditor *e,int button){
    static const int edges[]={0,82,145,208,271,334,430};
    int w=yg_min(yg_px(e,430),e->w-8),h=yg_px(e,42),p=yg_px(e,10);
    YGRect a=e->selection;
    int x=yg_clamp(a.r-w,4,e->w-4-w),y=a.b+p;
    if(y+h>e->h-4)y=a.y>=h+p+4?a.y-p-h:e->h-p-h;
    if(button<0)return (YGRect){x,y,x+w,y+h};
    return (YGRect){x+w*edges[button]/430,y,x+w*edges[button+1]/430,y+h};
}
static int yg_hit(const YGEditor *e,int x,int y){
    if(e->crop&&!e->dragging)for(int i=0;i<YG_BUTTONS;i++)if(yg_inside(yg_bar(e,i),x,y))return i;
    return -1;
}
#endif
