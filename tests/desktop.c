#define YG_TEST_DIB
#include "../desktop/editor.h"
#include <assert.h>
#include <stdio.h>
static unsigned seed=37;
static unsigned next(void){seed=seed*1664525u+1013904223u;return seed>>12;}
static bool testBytes(uint8_t *p,size_t n){while(n--)*p++=next();return true;}
static bool failedRandom(uint8_t *p,size_t n){(void)p;(void)n;return false;}
static void check(YGEditor *e){
    assert(e->count>0);
    const uint32_t *p=yg_verified(e);
    assert(p);
    YGRect s=e->selection;
    int w=yg_w(s),h=yg_h(s);
    size_t len=(size_t)w*h*4;
    uint32_t *out=malloc(len);
    assert(!yg_dib(e,out,len-1));
    assert(yg_dib(e,out,len));
    for(int y=0;y<h;y++)for(int x=0;x<w;x++){
        uint32_t expected=0xff000000|e->source[(y+s.y)*e->w+x+s.x];
        for(int i=e->count-1;i>=0;i--){
            YGMark m=e->marks[i];
            if(!yg_inside(m.area,x+s.x,y+s.y))continue;
            int idx=(y+s.y-m.area.y)/e->block*m.cols+(x+s.x-m.area.x)/e->block;
            expected=m.solid?0xff16171b:yg_colors[m.noise[idx]%8];break;
        }
        assert(expected==p[y*w+x]&&expected==out[(h-y-1)*w+x]);
    }
    free(out);
}
int main(void){
    int w=357,h=219;
    uint32_t *data=malloc(w*h*4);
    for(int j=0;j<w*h;j++)data[j]=0xff000000|next();
    assert(yg_valid_size(w,h)&&!yg_valid_size(-1,h)&&!yg_valid_size(32768,32768));
    YGEditor e;
    for(int i=0;i<80;i++){
        yg_init(&e,data,w,h,1+(i%5)*.25,testBytes);
        assert(!yg_verified(&e));
        yg_begin(&e,w-1,h-1);yg_commit(&e,3,2,false);
        assert(yg_w(e.selection)==w-3&&yg_h(e.selection)==h-2);
        assert(!yg_verified(&e));
        for(int j=0;j<14;j++){
            e.solid=j%3==2;
            yg_begin(&e,3+next()%(w-4),2+next()%(h-3));
            assert(yg_commit(&e,(int)(next()%(w+120))-60,(int)(next()%(h+120))-60,j==9));
            if(j==9)assert(e.marks[e.count-1].area.x==3&&e.marks[e.count-1].area.r==w);
        }
        check(&e);
        int n=e.count;
        yg_undo(&e,false);assert(e.count==n-1);check(&e);
        yg_undo(&e,true);assert(e.count==n);check(&e);
        YGRect m=e.marks[0].area;
        int pos=(m.y-e.selection.y)*yg_w(e.selection)+m.x-e.selection.x;
        e.crop[pos]^=1;assert(!yg_verified(&e));e.crop[pos]^=1;
        for(int k=0;k<YG_BUTTONS;k++){
            YGRect r=yg_bar(&e,k);
            assert(yg_hit(&e,r.x,r.y)==k);
        }
        yg_reset(&e);
        assert(!yg_verified(&e));
    }
    yg_init(&e,data,w,h,1,failedRandom);
    yg_begin(&e,0,0);assert(yg_commit(&e,w,h,false));
    yg_begin(&e,10,10);assert(!yg_commit(&e,40,40,false));
    assert(!yg_verified(&e));
    yg_reset(&e);free(data);
    puts("PASS 80 cases: scaling, clipping, overlap, row mask, undo/redo, corruption refusal, CF_DIB and RNG failure");
    return 0;
}
