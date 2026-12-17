#import <Cocoa/Cocoa.h>
#import <Carbon/Carbon.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <Security/SecRandom.h>
#import "editor.h"

static bool entropy(uint8_t *p,size_t n){return SecRandomCopyBytes(kSecRandomDefault,n,p)==errSecSuccess;}
static NSColor *rgb(unsigned v){
    return [NSColor colorWithSRGBRed:((v>>16)&255)/255.0 green:((v>>8)&255)/255.0 blue:(v&255)/255.0 alpha:1];
}
static CGContextRef bitmap(uint32_t *pixels,int w,int h){
    CGColorSpaceRef space=CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef c=CGBitmapContextCreate(pixels,w,h,8,4*w,space,kCGBitmapByteOrder32Little|kCGImageAlphaNoneSkipFirst);
    CGColorSpaceRelease(space);
    return c;
}
static CGImageRef makeImage(const uint32_t *pixels,int w,int h){
    if(!pixels)return NULL;
    CFDataRef data=CFDataCreate(NULL,(const UInt8*)pixels,(CFIndex)w*h*4);
    if(!data)return NULL;
    CGDataProviderRef provider=CGDataProviderCreateWithCFData(data);
    CGColorSpaceRef space=CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGImageRef image=CGImageCreate(w,h,8,32,w*4,space,kCGBitmapByteOrder32Little|kCGImageAlphaNoneSkipFirst,provider,NULL,false,kCGRenderingIntentDefault);
    CGColorSpaceRelease(space);CGDataProviderRelease(provider);CFRelease(data);
    return image;
}
static BOOL copyResult(YGEditor *e,NSPasteboard *board){
    const uint32_t *pixels=yg_verified(e);
    if(!pixels)return NO;
    int w=yg_w(e->selection),h=yg_h(e->selection);
    CGImageRef result=makeImage(pixels,w,h);
    if(!result)return NO;
    NSBitmapImageRep *rep=[[NSBitmapImageRep alloc] initWithCGImage:result];
    CGImageRelease(result);
    NSData *png=[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
    NSData *tiff=rep.TIFFRepresentation;
    if(!png.length||!tiff.length)return NO;
    NSPasteboardItem *item=[NSPasteboardItem new];
    if(![item setData:png forType:NSPasteboardTypePNG]||![item setData:tiff forType:NSPasteboardTypeTIFF])return NO;
    [board clearContents];
    return [board writeObjects:@[item]];
}
static void rounded(NSRect r,CGFloat radius,NSColor *c){
    [c setFill];[[NSBezierPath bezierPathWithRoundedRect:r xRadius:radius yRadius:radius] fill];
}
static void text(NSString *str,NSRect r,CGFloat size,NSColor *color){
    NSDictionary *attrs=@{NSFontAttributeName:[NSFont systemFontOfSize:size weight:NSFontWeightMedium],NSForegroundColorAttributeName:color};
    NSSize z=[str sizeWithAttributes:attrs];
    [str drawAtPoint:NSMakePoint(round(NSMidX(r)-z.width/2),round(NSMidY(r)-z.height/2)) withAttributes:attrs];
}
static void drawImage(CGImageRef image,NSRect r){
    if(!image)return;
    CGContextRef c=NSGraphicsContext.currentContext.CGContext;
    CGContextSaveGState(c);
    CGContextTranslateCTM(c,r.origin.x,NSMaxY(r));
    CGContextScaleCTM(c,1,-1);
    CGContextSetInterpolationQuality(c,kCGInterpolationNone);
    CGContextDrawImage(c,CGRectMake(0,0,r.size.width,r.size.height),image);
    CGContextRestoreGState(c);
}
@interface ShadeWindow : NSWindow
@end
@implementation ShadeWindow
-(BOOL)canBecomeKeyWindow{return YES;}
-(BOOL)canBecomeMainWindow{return YES;}
@end

@interface EditorView : NSView {
@public
    YGEditor e;
    uint32_t *source;
    CGImageRef frozen,edited;
    NSString *message;
    int hover;
    BOOL hideTools;
}
@property(copy) void (^endSession)(BOOL);
@property(strong) NSPasteboard *output;
-(instancetype)initWithFrame:(NSRect)frame shot:(CGImageRef)image;
-(void)refresh;
-(void)act:(int)command;
@end
@implementation EditorView
-(instancetype)initWithFrame:(NSRect)frame shot:(CGImageRef)image{
    if(!(self=[super initWithFrame:frame]))return nil;
    int w=(int)CGImageGetWidth(image),h=(int)CGImageGetHeight(image);
    if(!yg_valid_size(w,h))return nil;
    source=calloc((size_t)w*h,4);
    if(!source)return nil;
    CGContextRef c=bitmap(source,w,h);
    if(!c)return nil;
    CGContextDrawImage(c,CGRectMake(0,0,w,h),image);
    CGContextRelease(c);
    frozen=CGImageRetain(image);
    yg_init(&e,source,w,h,w/frame.size.width,entropy);
    hover=-1;
    return self;
}
-(void)dealloc{yg_reset(&e);free(source);if(frozen)CGImageRelease(frozen);if(edited)CGImageRelease(edited);}
-(BOOL)isFlipped{return YES;}
-(BOOL)acceptsFirstResponder{return YES;}
-(BOOL)acceptsFirstMouse:(NSEvent*)event{return YES;}
-(void)resetCursorRects{[self addCursorRect:self.bounds cursor:NSCursor.crosshairCursor];}
-(NSRect)logical:(YGRect)a{
    CGFloat sx=self.bounds.size.width/e.w,sy=self.bounds.size.height/e.h;
    return NSMakeRect(a.x*sx,a.y*sy,yg_w(a)*sx,yg_h(a)*sy);
}
-(NSPoint)pixel:(NSEvent*)event{
    NSPoint p=[self convertPoint:event.locationInWindow fromView:nil];
    return NSMakePoint(round(p.x*e.w/self.bounds.size.width),round(p.y*e.h/self.bounds.size.height));
}
-(void)refresh{
    if(edited)CGImageRelease(edited);
    edited=e.crop?makeImage(e.crop,yg_w(e.selection),yg_h(e.selection)):NULL;
    self.needsDisplay=YES;
}
-(void)drawRect:(NSRect)dirty{
    NSRect b=self.bounds;
    drawImage(frozen,b);
    [[NSColor colorWithWhite:0.03 alpha:.49] setFill];NSRectFillUsingOperation(b,NSCompositingOperationSourceOver);
    if(e.crop||e.dragging){
        NSRect s=[self logical:e.crop?e.selection:e.draft];
        if(e.crop)drawImage(edited,s);
        else{[NSGraphicsContext saveGraphicsState];NSRectClip(s);drawImage(frozen,b);[NSGraphicsContext restoreGraphicsState];}
        if(e.crop&&e.dragging){[(e.solid?rgb(0x16171b):rgb(0x806bed)) setFill];NSRectFill([self logical:e.draft]);}
        [rgb(0xb9aaff) setStroke];
        [NSBezierPath strokeRect:NSInsetRect(s,-.6,-.6)];
    }
    if(hideTools)return;
    if(e.crop&&!e.dragging){
        NSRect bar=[self logical:yg_bar(&e,-1)];
        rounded(bar,10,rgb(0x24243b));
        NSArray *names=@[@"随机色块",@"纯色",@"撤销",@"重选",@"取消",@"复制  ↵"];
        for(int i=0;i<YG_BUTTONS;i++){
            NSRect cell=[self logical:yg_bar(&e,i)];
            BOOL active=(i==YG_SOLID&&e.solid)||(i==YG_RANDOM&&!e.solid);
            if(i==YG_COPY||active||hover==i)
                rounded(NSInsetRect(cell,3,4),7,rgb(i==YG_COPY?0x7256e8:active?0x504477:0x393954));
            text(names[i],cell,13,(i==YG_UNDO&&!e.count)?rgb(0x88899e):NSColor.whiteColor);
        }
    }
    if(!e.dragging){
        NSString *hint=message?:(!e.crop?@"隐格   ·   拖动选取截图范围     Esc 取消":
              e.count?[NSString stringWithFormat:@"已遮盖 %d 处    ·    ⌘ Z 撤销    ·    回车复制    ·    Esc 取消",e.count]:
              @"拖动打码    ·    按住 Shift 遮整行    ·    Tab 切换样式");
        CGFloat w=MIN(b.size.width-16,MAX(300,16*hint.length+28));
        CGFloat y=e.crop&&[self logical:e.selection].origin.y<72?b.size.height-64:32;
        if(e.crop&&fabs([self logical:yg_bar(&e,-1)].origin.y-y)<48)y=y==32?b.size.height-64:32;
        NSRect r=NSMakeRect(round((b.size.width-w)/2),y,w,34);
        rounded(r,10,[rgb(0x1b1b31) colorWithAlphaComponent:.96]);
        text(hint,r,13,message?rgb(0xffd197):NSColor.whiteColor);
    }
}
-(void)act:(int)command{
    if(command==YG_CANCEL){self.endSession(NO);return;}
    if(e.dragging)return;
    message=nil;
    switch(command){
        case YG_SOLID:case YG_RANDOM:e.solid=command==YG_SOLID;break;
        case YG_UNDO:case -2:yg_undo(&e,command==-2);[self refresh];break;
        case YG_RESET:yg_reset(&e);[self refresh];break;
        case YG_COPY:
            if(!e.count){message=@"先拖动打码，再按回车复制";NSBeep();}
            else if(edited&&copyResult(&e,self.output)){self.endSession(YES);return;}
            else {message=@"校验或复制失败，请勿粘贴，请重试";NSBeep();}
            break;
    }
    self.needsDisplay=YES;
}
-(void)mouseMoved:(NSEvent*)ev{
    NSPoint p=[self pixel:ev];int next=hideTools?-1:yg_hit(&e,p.x,p.y);
    if(next!=hover){hover=next;self.needsDisplay=YES;}
    [(hover<0?NSCursor.crosshairCursor:NSCursor.pointingHandCursor) set];
}
-(void)mouseDown:(NSEvent*)ev{
    NSPoint p=[self pixel:ev];int key=hideTools?-1:yg_hit(&e,p.x,p.y);
    if(key>=0){[self act:key];return;}
    message=nil;
    yg_begin(&e,p.x,p.y);self.needsDisplay=YES;
}
-(void)mouseDragged:(NSEvent*)ev{
    NSPoint p=[self pixel:ev];
    yg_move(&e,p.x,p.y,(ev.modifierFlags&NSEventModifierFlagShift)!=0);
    self.needsDisplay=YES;
}
-(void)mouseUp:(NSEvent*)ev{
    if(!e.dragging)return;
    NSPoint p=[self pixel:ev];
    if(!yg_commit(&e,p.x,p.y,(ev.modifierFlags&NSEventModifierFlagShift)!=0)){
        // A failed edit must not allow the previous partial result to escape.
        yg_reset(&e);message=@"添加遮盖失败，已重置，请重新框选";
    }
    [self refresh];
}
-(void)rightMouseDown:(NSEvent*)ev{[self act:YG_CANCEL];}
-(BOOL)performKeyEquivalent:(NSEvent*)ev{
    if(ev.modifierFlags&NSEventModifierFlagCommand){
        if(ev.keyCode==kVK_ANSI_Z){[self act:(ev.modifierFlags&NSEventModifierFlagShift)?-2:YG_UNDO];return YES;}
        if(ev.keyCode==kVK_ANSI_C){[self act:YG_COPY];return YES;}
    }
    return [super performKeyEquivalent:ev];
}
-(void)keyDown:(NSEvent*)ev{
    if(ev.isARepeat)return;
    switch(ev.keyCode){
        case kVK_Escape:[self act:YG_CANCEL];break;
        case kVK_Return:case kVK_ANSI_KeypadEnter:[self act:YG_COPY];break;
        case kVK_Delete:[self act:YG_UNDO];break;
        case kVK_Tab:[self act:e.solid?YG_RANDOM:YG_SOLID];break;
        case kVK_ANSI_R:[self act:YG_RESET];break;
        case kVK_Space:hideTools=YES;self.needsDisplay=YES;break;
    }
}
-(void)keyUp:(NSEvent*)ev{if(ev.keyCode==kVK_Space){hideTools=NO;self.needsDisplay=YES;}}
@end

@interface App : NSObject <NSApplicationDelegate,NSWindowDelegate> {
    NSStatusItem *status;
    ShadeWindow *panel;
    NSRunningApplication *previous;
    EventHotKeyRef hotkey;
    EventHandlerRef handler;
    BOOL capturing;
    int shortcut;
}
-(void)capture;
@end

static NSString *shortcuts[]={@"⌥ ⇧ S",@"⌃ ⌥ S",@"⌥ ⇧ D"};
static OSStatus onHotKey(EventHandlerCallRef next,EventRef event,void *ctx){
    EventHotKeyID which;
    if(GetEventParameter(event,kEventParamDirectObject,typeEventHotKeyID,NULL,sizeof(which),NULL,&which)!=noErr||which.signature!='yng1')return eventNotHandledErr;
    [(__bridge App*)ctx capture];
    return noErr;
}
@implementation App
-(void)alert:(NSString*)title body:(NSString*)body settings:(BOOL)settings{
    [NSApp activateIgnoringOtherApps:YES];
    NSAlert *a=[NSAlert new];a.messageText=title;a.informativeText=body;
    [a addButtonWithTitle:settings?@"打开系统设置":@"知道了"];
    if(settings)[a addButtonWithTitle:@"稍后"];
    if([a runModal]==NSAlertFirstButtonReturn&&settings)
        [NSWorkspace.sharedWorkspace openURL:[NSURL URLWithString:@"x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"]];
}
-(BOOL)bind:(int)i{
    if(i<0||i>2||!handler)return NO;
    if(hotkey&&shortcut==i)return YES;
    EventHotKeyRef replacement=NULL;
    EventHotKeyID ident={'yng1',(UInt32)i+1};
    UInt32 mods=optionKey|(i==1?controlKey:shiftKey);
    if(RegisterEventHotKey(i==2?kVK_ANSI_D:kVK_ANSI_S,mods,ident,GetApplicationEventTarget(),0,&replacement)!=noErr)return NO;
    if(hotkey)UnregisterEventHotKey(hotkey);
    hotkey=replacement;shortcut=i;
    [NSUserDefaults.standardUserDefaults setInteger:i forKey:@"shortcut"];
    return YES;
}
-(void)menu{
    NSMenu *menu=[NSMenu new];
    NSString *label=hotkey?[NSString stringWithFormat:@"截图打码      %@",shortcuts[shortcut]]:@"截图打码";
    NSMenuItem *item=[menu addItemWithTitle:label action:@selector(menuCapture:) keyEquivalent:@""];
    item.target=self;
    NSMenu *sub=[NSMenu new];
    for(int i=0;i<3;i++){
        NSMenuItem *opt=[sub addItemWithTitle:shortcuts[i] action:@selector(changeKey:) keyEquivalent:@""];
        opt.target=self;opt.tag=i;opt.state=hotkey&&i==shortcut?NSControlStateValueOn:NSControlStateValueOff;
    }
    [menu addItemWithTitle:@"全局快捷键" action:nil keyEquivalent:@""].submenu=sub;
    [menu addItemWithTitle:@"使用说明" action:@selector(help:) keyEquivalent:@""].target=self;
    [menu addItem:NSMenuItem.separatorItem];
    [menu addItemWithTitle:@"退出隐格打码" action:@selector(terminate:) keyEquivalent:@"q"];
    status.menu=menu;
    status.button.toolTip=[@"隐格打码  " stringByAppendingString:label];
}
-(void)changeKey:(NSMenuItem*)item{
    if(![self bind:(int)item.tag])[self alert:@"这个快捷键已被占用" body:@"请从菜单栏选择其他组合。" settings:NO];
    [self menu];
}
-(void)help:(id)sender{
    NSString *key=hotkey?shortcuts[shortcut]:@"菜单栏中的「截图打码」";
    [self alert:@"隐格打码已在菜单栏运行"
       body:[NSString stringWithFormat:@"按 %@，在鼠标所在的屏幕上拖动选取截图范围。再拖动几次给隐私信息打码，按回车复制。\n\n按住 Shift 遮整行，Tab 切换样式，⌘ Z 撤销，Esc 取消。首次截图时请允许屏幕录制权限。隐格只在触发时截取单帧，不保存原图。",key]
       settings:NO];
}
-(void)applicationDidFinishLaunching:(NSNotification*)note{
    NSString *identifier=NSBundle.mainBundle.bundleIdentifier;
    if(identifier&&[NSRunningApplication runningApplicationsWithBundleIdentifier:identifier].count>1){[NSApp terminate:nil];return;}
    status=[NSStatusBar.systemStatusBar statusItemWithLength:NSVariableStatusItemLength];
    status.button.image=[NSImage imageWithSystemSymbolName:@"viewfinder" accessibilityDescription:@"隐格打码"];
    if(!status.button.image)status.button.title=@"隐格";
    EventTypeSpec et={kEventClassKeyboard,kEventHotKeyPressed};
    InstallApplicationEventHandler(onHotKey,1,&et,(__bridge void*)self,&handler);
    int preferred=(int)[NSUserDefaults.standardUserDefaults integerForKey:@"shortcut"];
    BOOL ok=[self bind:preferred];
    [self menu];
    if(!ok)[self alert:@"未能注册快捷键" body:@"请点菜单栏的取景框图标，更换全局快捷键，或直接点「截图打码」。" settings:NO];
    else if(![NSUserDefaults.standardUserDefaults boolForKey:@"sawHelp"]){
        [self help:nil];[NSUserDefaults.standardUserDefaults setBool:YES forKey:@"sawHelp"];
    }
}
-(void)applicationWillTerminate:(NSNotification*)note{
    if(hotkey)UnregisterEventHotKey(hotkey);
    if(handler)RemoveEventHandler(handler);
}
-(void)menuCapture:(id)sender{[self performSelector:@selector(capture) withObject:nil afterDelay:.18];}
-(void)complete:(BOOL)copied{
    if(!panel)return;
    panel.delegate=nil;
    [panel orderOut:nil];panel.contentView=nil;panel=nil;
    if(previous&&!previous.terminated&&NSApp.active)[previous activateWithOptions:0];
    previous=nil;
    if(copied){
        status.button.image=[NSImage imageWithSystemSymbolName:@"checkmark.circle.fill" accessibilityDescription:@"已复制"];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,NSEC_PER_SEC),dispatch_get_main_queue(),^{
            self->status.button.image=[NSImage imageWithSystemSymbolName:@"viewfinder" accessibilityDescription:@"隐格打码"];
        });
    }
}
-(void)windowDidResignKey:(NSNotification*)note{if(note.object==panel)[self complete:NO];}
-(void)applicationDidChangeScreenParameters:(NSNotification*)note{if(panel)[self complete:NO];}
-(void)show:(CGImageRef)shot screen:(NSScreen*)screen{
    capturing=NO;
    if(!shot||![NSScreen.screens containsObject:screen]){
        [self alert:@"未能截取屏幕" body:@"请检查屏幕录制权限和显示器连接，再试一次。" settings:YES];return;
    }
    NSRect frame=screen.frame;
    EditorView *view=[[EditorView alloc] initWithFrame:NSMakeRect(0,0,frame.size.width,frame.size.height) shot:shot];
    if(!view){[self alert:@"图像过大" body:@"请降低显示器分辨率再试。" settings:NO];return;}
    view.output=NSPasteboard.generalPasteboard;
    __weak App *owner=self;
    view.endSession=^(BOOL copied){[owner complete:copied];};
    panel=[[ShadeWindow alloc] initWithContentRect:frame styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
    panel.releasedWhenClosed=NO;panel.hasShadow=NO;panel.acceptsMouseMovedEvents=YES;
    panel.level=NSScreenSaverWindowLevel;
    panel.collectionBehavior=NSWindowCollectionBehaviorCanJoinAllSpaces|NSWindowCollectionBehaviorFullScreenAuxiliary|NSWindowCollectionBehaviorStationary;
    panel.contentView=view;panel.delegate=self;
    [NSApp activateIgnoringOtherApps:YES];
    [panel makeKeyAndOrderFront:nil];[panel makeFirstResponder:view];
}
-(void)capture{
    if(capturing||panel||NSApp.modalWindow)return;
    if(!CGPreflightScreenCaptureAccess()&&!CGRequestScreenCaptureAccess()){
        [self alert:@"需要屏幕录制权限" body:@"在「隐私与安全性」的屏幕录制设置中允许隐格打码。如系统提示，请退出并重新打开应用。" settings:YES];return;
    }
    NSScreen *screen=NSScreen.mainScreen;
    for(NSScreen *s in NSScreen.screens)if(NSPointInRect(NSEvent.mouseLocation,s.frame)){screen=s;break;}
    CGDirectDisplayID screenID=[screen.deviceDescription[@"NSScreenNumber"] unsignedIntValue];
    previous=NSWorkspace.sharedWorkspace.frontmostApplication;
    capturing=YES;
    [SCShareableContent getShareableContentExcludingDesktopWindows:NO onScreenWindowsOnly:YES completionHandler:^(SCShareableContent *content,NSError *err){
        SCDisplay *display=nil;
        for(SCDisplay *d in content.displays)if(d.displayID==screenID){display=d;break;}
        if(!display){dispatch_async(dispatch_get_main_queue(),^{[self show:NULL screen:screen];});return;}
        SCContentFilter *filter=[[SCContentFilter alloc] initWithDisplay:display excludingWindows:@[]];
        SCStreamConfiguration *cfg=[SCStreamConfiguration new];
        cfg.width=lround(display.width*filter.pointPixelScale);cfg.height=lround(display.height*filter.pointPixelScale);
        cfg.showsCursor=NO;cfg.capturesAudio=NO;
        [SCScreenshotManager captureImageWithFilter:filter configuration:cfg completionHandler:^(CGImageRef image,NSError *error){
            CGImageRef shot=image?CGImageRetain(image):NULL;
            dispatch_async(dispatch_get_main_queue(),^{
                [self show:shot screen:screen];if(shot)CGImageRelease(shot);
            });
        }];
    }];
}
@end
#ifdef YG_TEST
#import "mac-test.inc"
#endif
int main(int argc,const char **argv){
    @autoreleasepool{
        NSApplication *app=NSApplication.sharedApplication;
        [app setActivationPolicy:NSApplicationActivationPolicyAccessory];
#ifdef YG_TEST
        return runTests(argc,argv);
#else
        __attribute__((objc_precise_lifetime)) App *delegate=[App new];
        app.delegate=delegate;[app run];
        (void)delegate;
#endif
    }
    return 0;
}
