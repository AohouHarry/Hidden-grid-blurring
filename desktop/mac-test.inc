// Offscreen test driver: synthetic UI fixtures only, no desktop capture, no general pasteboard.
#include <assert.h>
@interface KeyProbe : App
@property int hits;
@end
@implementation KeyProbe
-(void)capture{self.hits++;}
@end
static void testHotKey(void){
    KeyProbe *target=[KeyProbe new];
    EventTypeSpec type={kEventClassKeyboard,kEventHotKeyPressed};
    EventHandlerRef handler=NULL;
    assert(InstallApplicationEventHandler(onHotKey,1,&type,(__bridge void*)target,&handler)==noErr);
    EventHotKeyID ident={'yng1',1};
    EventHotKeyRef reg=NULL;
    OSStatus registered=RegisterEventHotKey(kVK_ANSI_S,optionKey|shiftKey,ident,GetApplicationEventTarget(),0,&reg);
    if(registered==noErr)UnregisterEventHotKey(reg);
    EventRef event=NULL;
    assert(CreateEvent(NULL,kEventClassKeyboard,kEventHotKeyPressed,0,kEventAttributeNone,&event)==noErr);
    assert(SetEventParameter(event,kEventParamDirectObject,typeEventHotKeyID,sizeof(ident),&ident)==noErr);
    assert(SendEventToEventTarget(event,GetApplicationEventTarget())==noErr);
    ReleaseEvent(event);RemoveEventHandler(handler);
    assert(target.hits==1);
    printf("PASS synthetic hotkey dispatch, default binding probe returned %d (0 = available)\n",(int)registered);
}
static CGImageRef render(int w,int h,void (^draw)(void)){
    CGContextRef c=bitmap(NULL,w,h);assert(c);
    NSGraphicsContext *context=[NSGraphicsContext graphicsContextWithCGContext:c flipped:YES];
    [NSGraphicsContext saveGraphicsState];NSGraphicsContext.currentContext=context;
    CGContextTranslateCTM(c,0,h);CGContextScaleCTM(c,1,-1);
    [NSColor.whiteColor setFill];NSRectFill(NSMakeRect(0,0,w,h));
    draw();
    CGImageRef img=CGBitmapContextCreateImage(c);
    [NSGraphicsContext restoreGraphicsState];CGContextRelease(c);
    return img;
}
static NSData *pngData(CGImageRef image){
    return [[[NSBitmapImageRep alloc] initWithCGImage:image] representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
}
static void title(NSString *s,int x,int y,int size,unsigned color,BOOL bold){
    [s drawAtPoint:NSMakePoint(x,y) withAttributes:@{NSFontAttributeName:[NSFont systemFontOfSize:size weight:bold?NSFontWeightSemibold:NSFontWeightRegular],NSForegroundColorAttributeName:rgb(color)}];
}
static bool fixtureBytes(uint8_t *out,size_t n){
    uint32_t s=824;
    while(n--){s=s*1664525u+1013904223u;*out++=s>>24;}
    return true;
}
static uint32_t *decodeRaw(CGImageRef img){
    int w=(int)CGImageGetWidth(img),h=(int)CGImageGetHeight(img);
    uint32_t *p=calloc((size_t)w*h,4);
    CGContextRef c=bitmap(p,w,h);assert(c);
    CGContextDrawImage(c,CGRectMake(0,0,w,h),img);CGContextRelease(c);
    for(int i=0;i<w*h;i++)p[i]|=0xff000000;
    return p;
}
static void dragRect(YGEditor *state,int x,int y,int r,int b){
    yg_begin(state,x,y);assert(state->dragging);assert(yg_commit(state,r,b,false));
}
static CGImageRef receipt(void){
    return render(1100,672,^{
        rounded(NSMakeRect(0,0,1100,672),0,rgb(0xebeaf7));
        rounded(NSMakeRect(166,109,768,430),24,NSColor.whiteColor);
        title(@"我的水果订单",210,146,29,0x1b2037,YES);
        title(@"虚构示例",802,154,18,0x8078a4,NO);
        rounded(NSMakeRect(208,211,680,1),0,rgb(0xe6e5ef));
        title(@"商品",210,234,21,0x71778f,NO);
        title(@"香蕉   ×   3 串",380,234,22,0x21233d,YES);
        title(@"¥ 19.80",803,234,22,0x21233d,YES);
        title(@"收件人",210,303,21,0x71778f,NO);
        title(@"小吗喽    000 1234 5678",380,303,22,0x21233d,NO);
        title(@"送到哪里",210,370,21,0x71778f,NO);
        title(@"花果山水帘洞东门第 7 棵树下",380,370,22,0x21233d,NO);
        rounded(NSMakeRect(208,435,680,1),0,rgb(0xe6e5ef));
        title(@"备注",210,464,21,0x71778f,NO);
        title(@"请挂树上，谢谢。",380,464,22,0x5b45c9,YES);
    });
}
static void saveFixture(NSString *dir,NSString *file,NSData *data){
    if(dir)assert([data writeToFile:[dir stringByAppendingPathComponent:file] atomically:YES]);
}
static int runTests(int argc,const char **argv){
    testHotKey();
    NSString *dir=argc==2?[NSString stringWithUTF8String:argv[1]]:nil;
    NSPasteboard *pb=[NSPasteboard pasteboardWithUniqueName];
    CGImageRef shot=receipt();
    EditorView *v=[[EditorView alloc] initWithFrame:NSMakeRect(0,0,1100,672) shot:shot];
    assert(v);
    v.output=pb;
    __block BOOL finished=NO,copied=NO;
    v.endSession=^(BOOL success){finished=YES;copied=success;};
    dragRect(&v->e,950,552,150,96);[v refresh];
    NSInteger unchanged=pb.changeCount;
    assert(!copyResult(&v->e,pb)&&pb.changeCount==unchanged);
    dragRect(&v->e,374,301,681,333);
    [v act:YG_SOLID];dragRect(&v->e,374,368,833,401);
    [v refresh];assert(v->e.count==2);
    CGImageRef live=render(1100,672,^{[v drawRect:v.bounds];});
    saveFixture(dir,@"desktop.png",pngData(live));CGImageRelease(live);
    const uint32_t *safe=yg_verified(&v->e);assert(safe);
    int offset=(370-96)*800+400-150;
    assert(safe[offset]==0xff16171b);
    v->e.crop[offset]^=1;
    assert(!copyResult(&v->e,pb)&&pb.changeCount==unchanged);
    v->e.crop[offset]^=1;
    NSEvent *enter=[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:0 context:nil characters:@"\r" charactersIgnoringModifiers:@"\r" isARepeat:NO keyCode:kVK_Return];
    [v keyDown:enter];assert(finished&&copied);
    for(NSString *kind in @[NSPasteboardTypePNG,NSPasteboardTypeTIFF]){
        NSData *encoded=[pb dataForType:kind];assert(encoded.length);
        NSBitmapImageRep *rep=[NSBitmapImageRep imageRepWithData:encoded];
        assert(rep.pixelsWide==800&&rep.pixelsHigh==456);
        uint32_t *out=decodeRaw(rep.CGImage);
        assert(!memcmp(out,safe,800*456*4));free(out);
        if([kind isEqual:NSPasteboardTypePNG])saveFixture(dir,@"clipboard.png",encoded);
    }
    printf("PASS Enter, private PNG and TIFF pasteboard round trip, no-mark and 1-pixel corruption blocked\n");
    [v act:YG_UNDO];assert(v->e.count==1);
    [v act:-2];assert(v->e.count==2);
    [v act:YG_RESET];assert(!v->e.crop);
    unchanged=pb.changeCount;[v act:YG_CANCEL];assert(!copied&&pb.changeCount==unchanged);
    CGImageRelease(shot);
    CGImageRef raw[2],mosaic[2],redacted[2];
    NSData *encoded[2];
    uint32_t *inputs[2];
    int w=438,h=116;
    for(int k=0;k<2;k++){
        raw[k]=render(w,h,^{
            title(@"取件码",26,44,22,0x6a6d87,NO);
            title(k?@"8888 8888":@"1111 1111",150,28,46,0x181930,YES);
        });
        inputs[k]=decodeRaw(raw[k]);
        YGEditor state;yg_init(&state,inputs[k],w,h,1,fixtureBytes);
        dragRect(&state,0,0,w,h);dragRect(&state,136,22,410,92);
        assert(copyResult(&state,pb));
        encoded[k]=[pb dataForType:NSPasteboardTypePNG];
        redacted[k]=makeImage(yg_verified(&state),w,h);
        uint32_t *avg=malloc(w*h*4);memcpy(avg,inputs[k],w*h*4);
        for(int y=18;y<96;y+=13)for(int x=132;x<414;x+=13){
            int right=yg_min(414,x+13);int sum=0,n=0;
            for(int j=y;j<y+13;j++)for(int i=x;i<right;i++){sum+=(inputs[k][j*w+i]>>8)&255;n++;}
            uint32_t c=0xff000000|((sum/n)*0x010101);
            for(int j=y;j<y+13;j++)for(int i=x;i<right;i++)avg[j*w+i]=c;
        }
        mosaic[k]=makeImage(avg,w,h);
        free(avg);yg_reset(&state);
    }
    assert([encoded[0] isEqualToData:encoded[1]]);
    int diff=0;for(int i=0;i<w*h;i++)diff+=inputs[0][i]!=inputs[1][i];
    assert(diff>0);
    printf("PASS %d input pixels differ, fixed randomness: entire PNG identical (%lu bytes)\n",diff,(unsigned long)encoded[0].length);
    for(int k=0;k<2;k++){
        CGImageRef left=raw[k],mid=mosaic[k],right=redacted[k];
        CGImageRef comparison=render(1410,188,^{
            rounded(NSMakeRect(0,0,1410,188),0,rgb(0xf2f1f9));
            title(k?@"原图 B":@"原图 A",34,17,21,0x30304d,YES);
            title(@"普通马赛克 · 分块取平均值",496,17,21,0x30304d,YES);
            title(@"隐格 · 固定同一组测试随机数",958,17,21,0x6249cf,YES);
            drawImage(left,NSMakeRect(24,55,w,h));drawImage(mid,NSMakeRect(486,55,w,h));drawImage(right,NSMakeRect(948,55,w,h));
        });
        saveFixture(dir,k?@"compare-b.png":@"compare-a.png",pngData(comparison));
        CGImageRelease(comparison);CGImageRelease(left);CGImageRelease(mid);CGImageRelease(right);free(inputs[k]);
    }
    [pb releaseGlobally];
    printf("PASS synthetic overlay and A/B proof images\n");
    return 0;
}
