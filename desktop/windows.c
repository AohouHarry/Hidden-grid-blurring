#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#include <windows.h>
#include <windowsx.h>
#include <shellapi.h>
#include <bcrypt.h>
#include <stdint.h>
#include <wchar.h>
#include "editor.h"

#define APP L"隐格打码"
#define TRAY (WM_APP+1)
#define PROFILE L"Software\\YingeCapture"
static HWND window,lastWindow;
static NOTIFYICONDATAW tray;
static UINT restart;
static int keyIndex=-1,hover=-1;
static const wchar_t *keys[]={L"Alt + Shift + S",L"Ctrl + Alt + S",L"Alt + Shift + D"};
static const wchar_t *warning;
static YGEditor e;
static bool active,hideTools;
static HDC back,dark;
static HBITMAP screenBitmap;
static HFONT font;

static bool entropy(uint8_t *p,size_t n){
    return BCryptGenRandom(NULL,p,(ULONG)n,BCRYPT_USE_SYSTEM_PREFERRED_RNG)==0;
}
static uint32_t setting(const wchar_t *name){
    DWORD val=0,len=sizeof(val);
    RegGetValueW(HKEY_CURRENT_USER,PROFILE,name,RRF_RT_REG_DWORD,NULL,&val,&len);
    return val;
}
static void remember(const wchar_t *name,DWORD value){
    HKEY key;
    if(RegCreateKeyExW(HKEY_CURRENT_USER,PROFILE,0,NULL,0,KEY_SET_VALUE,NULL,&key,NULL)==ERROR_SUCCESS){
        RegSetValueExW(key,name,0,REG_DWORD,(BYTE*)&value,sizeof(value));
        RegCloseKey(key);
    }
}
static bool bindKey(int i){
    if(i<0||i>2)return false;
    if(keyIndex==i)return true;
    if(!RegisterHotKey(window,101+i,MOD_NOREPEAT|MOD_ALT|(i==1?MOD_CONTROL:MOD_SHIFT),i==2?'D':'S'))return false;
    if(keyIndex>=0)UnregisterHotKey(window,101+keyIndex);
    keyIndex=i;remember(L"hotkey",i);
    swprintf(tray.szTip,128,L"隐格打码  ·  %ls",keys[i]);
    Shell_NotifyIconW(NIM_MODIFY,&tray);
    return true;
}
static void help(void){
    wchar_t info[420];
    swprintf(info,420,L"隐格已在任务栏托盘运行。\n\n使用 %ls，在鼠标所在的屏幕上拖动选取截图范围。继续拖动打码，回车复制到剪贴板。\n\nShift 拖动遮整行，Tab 切换样式，Ctrl + Z 撤销，Esc 取消。右击托盘图标可以换快捷键或退出。\n\n只在你触发时截图，不保存原图。",keyIndex<0?L"托盘图标":keys[keyIndex]);
    MessageBoxW(NULL,info,APP,MB_OK|MB_ICONINFORMATION|MB_SETFOREGROUND);
}
static BITMAPINFO format(int w,int h){
    BITMAPINFO v={0};v.bmiHeader.biSize=sizeof(BITMAPINFOHEADER);
    v.bmiHeader.biWidth=w;v.bmiHeader.biHeight=h;v.bmiHeader.biPlanes=1;
    v.bmiHeader.biBitCount=32;v.bmiHeader.biCompression=BI_RGB;
    return v;
}
// CF_DIB is bottom-up and contains only the checked crop, not a handle to the desktop.
static bool copyResult(void){
    int w=yg_w(e.selection),h=yg_h(e.selection);
    BITMAPINFO formatOut=format(w,h);
    HGLOBAL mem=GlobalAlloc(GMEM_MOVEABLE|GMEM_ZEROINIT,sizeof(BITMAPINFOHEADER)+(size_t)w*h*4);
    if(!mem)return false;
    BITMAPINFOHEADER *header=GlobalLock(mem);
    if(!header){GlobalFree(mem);return false;}
    *header=formatOut.bmiHeader;
    uint32_t *dst=(uint32_t*)(header+1);
    bool valid=yg_dib(&e,dst,(size_t)w*h*4);
    GlobalUnlock(mem);
    if(!valid){GlobalFree(mem);return false;}
    bool ok=false;
    for(int attempt=0;attempt<5;attempt++){
        if(OpenClipboard(window)){
            ok=EmptyClipboard()&&SetClipboardData(CF_DIB,mem)!=NULL;
            CloseClipboard();break;
        }
        Sleep(12);
    }
    if(!ok)GlobalFree(mem);
    return ok;
}
static void finish(bool restore){
    active=false;
    if(GetCapture()==window)ReleaseCapture();
    ShowWindow(window,SW_HIDE);
    if(restore&&lastWindow&&IsWindow(lastWindow))SetForegroundWindow(lastWindow);
    yg_reset(&e);
    if(back){HBITMAP b=(HBITMAP)GetCurrentObject(back,OBJ_BITMAP);DeleteDC(back);DeleteObject(b);back=NULL;}
    if(dark){HBITMAP b=(HBITMAP)GetCurrentObject(dark,OBJ_BITMAP);DeleteDC(dark);DeleteObject(b);dark=NULL;}
    if(font){DeleteObject(font);font=NULL;}
    if(screenBitmap){DeleteObject(screenBitmap);screenBitmap=NULL;}
    e.source=NULL;
}
static bool allocateFrames(HDC desk,RECT rect,double scale){
    int w=rect.right-rect.left,h=rect.bottom-rect.top;
    if(!yg_valid_size(w,h))return false;
    BITMAPINFO info=format(w,-h);
    uint32_t *source=NULL,*dim=NULL;
    screenBitmap=CreateDIBSection(desk,&info,DIB_RGB_COLORS,(void**)&source,NULL,0);
    back=CreateCompatibleDC(desk);dark=CreateCompatibleDC(desk);
    if(!screenBitmap||!source||!back||!dark)return false;
    HBITMAP old=SelectObject(back,screenBitmap);
    BOOL ok=BitBlt(back,0,0,w,h,desk,rect.left,rect.top,SRCCOPY|CAPTUREBLT);
    GdiFlush();SelectObject(back,old);
    if(!ok)return false;
    HBITMAP d=CreateDIBSection(desk,&info,DIB_RGB_COLORS,(void**)&dim,NULL,0);
    if(!d||!dim){if(d)DeleteObject(d);return false;}
    SelectObject(dark,d);
    HBITMAP buffer=CreateCompatibleBitmap(desk,w,h);
    if(!buffer)return false;
    SelectObject(back,buffer);
    for(size_t i=0;i<(size_t)w*h;i++)dim[i]=(source[i]&0xfefefe)>>1;
    yg_init(&e,source,w,h,scale,entropy);
    font=CreateFontW(-yg_px(&e,14),0,0,0,FW_MEDIUM,FALSE,FALSE,FALSE,DEFAULT_CHARSET,0,0,CLEARTYPE_QUALITY,DEFAULT_PITCH,L"Microsoft YaHei UI");
    if(!font)return false;
    SelectObject(back,font);SetBkMode(back,TRANSPARENT);
    return true;
}
static void capture(void){
    if(active)return;
    lastWindow=GetForegroundWindow();
    POINT point;GetCursorPos(&point);
    HMONITOR monitor=MonitorFromPoint(point,MONITOR_DEFAULTTONEAREST);
    MONITORINFO mi={.cbSize=sizeof(mi)};
    if(!GetMonitorInfoW(monitor,&mi))return;
    RECT r=mi.rcMonitor;
    SetWindowPos(window,NULL,r.left,r.top,r.right-r.left,r.bottom-r.top,SWP_NOACTIVATE|SWP_NOZORDER);
    double scale=GetDpiForWindow(window)/96.0;
    HDC desk=GetDC(NULL);
    bool ok=desk&&allocateFrames(desk,r,scale>0?scale:1);
    if(desk)ReleaseDC(NULL,desk);
    if(!ok){
        finish(false);
        MessageBoxW(NULL,L"无法截取当前显示器，请检查屏幕状态和可用内存。",APP,MB_OK|MB_ICONWARNING);return;
    }
    warning=NULL;hover=-1;hideTools=false;active=true;
    SetWindowPos(window,HWND_TOPMOST,r.left,r.top,e.w,e.h,SWP_SHOWWINDOW);
    SetForegroundWindow(window);SetFocus(window);
    InvalidateRect(window,NULL,FALSE);UpdateWindow(window);
}
static RECT winrect(YGRect a){return (RECT){a.x,a.y,a.r,a.b};}
static void fill(YGRect a,COLORREF color,int radius){
    HBRUSH b=CreateSolidBrush(color);
    HGDIOBJ oldBrush=SelectObject(back,b),oldPen=SelectObject(back,GetStockObject(NULL_PEN));
    if(radius)RoundRect(back,a.x,a.y,a.r+1,a.b+1,radius,radius);
    else {RECT r=winrect(a);FillRect(back,&r,b);}
    SelectObject(back,oldBrush);SelectObject(back,oldPen);DeleteObject(b);
}
static void label(const wchar_t *str,YGRect a,COLORREF color){
    RECT r=winrect(a);SetTextColor(back,color);
    DrawTextW(back,str,-1,&r,DT_CENTER|DT_VCENTER|DT_SINGLELINE|DT_NOPREFIX);
}
static void paint(HDC out){
    BitBlt(back,0,0,e.w,e.h,dark,0,0,SRCCOPY);
    if(e.crop||e.dragging){
        YGRect s=e.crop?e.selection:e.draft;
        if(yg_w(s)>0&&yg_h(s)>0){
            if(e.crop){
                BITMAPINFO fmt=format(yg_w(s),-yg_h(s));
                SetDIBitsToDevice(back,s.x,s.y,yg_w(s),yg_h(s),0,0,0,yg_h(s),e.crop,&fmt,DIB_RGB_COLORS);
            }else{
                HDC src=CreateCompatibleDC(back);
                HGDIOBJ old=SelectObject(src,screenBitmap);
                BitBlt(back,s.x,s.y,yg_w(s),yg_h(s),src,s.x,s.y,SRCCOPY);
                SelectObject(src,old);DeleteDC(src);
            }
            if(e.crop&&e.dragging)fill(e.draft,e.solid?RGB(22,23,27):RGB(128,107,237),0);
            RECT frame=winrect(s);InflateRect(&frame,1,1);
            HBRUSH line=CreateSolidBrush(RGB(185,170,255));FrameRect(back,&frame,line);DeleteObject(line);
        }
    }
    if(!e.dragging&&!hideTools){
        if(e.crop){
            const wchar_t *names[]={L"随机色块",L"纯色",L"撤销",L"重选",L"取消",L"复制  ↵"};
            fill(yg_bar(&e,-1),RGB(36,36,59),yg_px(&e,17));
            for(int i=0;i<YG_BUTTONS;i++){
                YGRect a=yg_bar(&e,i);int gap=yg_px(&e,4);
                YGRect inset={a.x+gap,a.y+gap,a.r-gap,a.b-gap};
                bool selected=i==(e.solid?YG_SOLID:YG_RANDOM);
                if(i==YG_COPY||selected||i==hover)fill(inset,i==YG_COPY?RGB(114,86,232):selected?RGB(80,68,119):RGB(57,57,84),yg_px(&e,12));
                label(names[i],a,i==YG_UNDO&&!e.count?RGB(136,137,158):RGB(255,255,255));
            }
        }
        const wchar_t *hint=warning?warning:!e.crop?L"隐格   ·   拖动选取截图范围     Esc 取消":
            !e.count?L"拖动打码    ·    按住 Shift 遮整行    ·    Tab 切换样式":
            L"继续拖动打码    ·    Ctrl Z 撤销    ·    回车复制    ·    Esc 取消";
        int y=e.crop&&e.selection.y<yg_px(&e,72)?e.h-yg_px(&e,64):yg_px(&e,32);
        if(e.crop&&abs(yg_bar(&e,-1).y-y)<yg_px(&e,48))y=y>e.h/2?yg_px(&e,32):e.h-yg_px(&e,64);
        int hw=yg_min(e.w/2-3,yg_px(&e,214));
        YGRect hintRect={e.w/2-hw,y,e.w/2+hw,y+yg_px(&e,35)};
        fill(hintRect,RGB(27,27,49),yg_px(&e,16));
        label(hint,hintRect,warning?RGB(255,209,151):RGB(255,255,255));
    }
    BitBlt(out,0,0,e.w,e.h,back,0,0,SRCCOPY);
}
static void act(int command){
    if(command==YG_CANCEL){finish(true);return;}
    if(e.dragging)return;
    warning=NULL;
    switch(command){
        case YG_RANDOM:case YG_SOLID:e.solid=command==YG_SOLID;break;
        case YG_UNDO:case -2:yg_undo(&e,command==-2);break;
        case YG_RESET:yg_reset(&e);break;
        case YG_COPY:
            if(!e.count)warning=L"先拖动打码，再按回车复制";
            else if(copyResult()){finish(true);return;}
            else warning=L"校验或复制失败，请勿粘贴，请重试";
            MessageBeep(MB_ICONWARNING);break;
    }
    InvalidateRect(window,NULL,FALSE);
}
static void popup(void){
    HMENU menu=CreatePopupMenu(),sub=CreatePopupMenu();
    for(int i=0;i<3;i++)AppendMenuW(sub,MF_STRING|(i==keyIndex?MF_CHECKED:0),101+i,keys[i]);
    AppendMenuW(menu,MF_STRING,1,L"截图打码");
    AppendMenuW(menu,MF_POPUP,(UINT_PTR)sub,L"全局快捷键");
    AppendMenuW(menu,MF_STRING,2,L"使用说明");
    AppendMenuW(menu,MF_SEPARATOR,0,NULL);
    AppendMenuW(menu,MF_STRING,3,L"退出隐格打码");
    POINT pt;GetCursorPos(&pt);SetForegroundWindow(window);
    UINT cmd=TrackPopupMenu(menu,TPM_RETURNCMD|TPM_RIGHTBUTTON,pt.x,pt.y,0,window,NULL);
    DestroyMenu(menu);PostMessageW(window,WM_NULL,0,0);
    if(cmd==1)SetTimer(window,10,180,NULL);
    if(cmd==2)help();
    if(cmd==3)DestroyWindow(window);
    if(cmd>=101&&cmd<=103&&!bindKey(cmd-101))
        MessageBoxW(NULL,L"快捷键已被占用，请选择其他组合。",APP,MB_OK|MB_ICONWARNING);
}
static LRESULT CALLBACK proc(HWND hwnd,UINT msg,WPARAM w,LPARAM l){
    int x=GET_X_LPARAM(l),y=GET_Y_LPARAM(l);
    if(restart&&msg==restart){Shell_NotifyIconW(NIM_ADD,&tray);return 0;}
    switch(msg){
        case WM_HOTKEY:if((int)w==keyIndex+101)capture();return 0;
        case WM_TIMER:if(w==10){KillTimer(hwnd,10);capture();}return 0;
        case TRAY:
            if(!active&&l==WM_RBUTTONUP)popup();
            if(!active&&l==WM_LBUTTONUP)SetTimer(hwnd,10,130,NULL);
            return 0;
        case WM_DISPLAYCHANGE:case WM_QUERYENDSESSION:
            if(active)finish(false);
            return TRUE;
        case WM_ACTIVATE:
            if(active&&LOWORD(w)==WA_INACTIVE)finish(false);
            return 0;
        case WM_CLOSE:if(active)finish(true);else DestroyWindow(hwnd);return 0;
        case WM_DESTROY:
            if(active)finish(false);
            if(keyIndex>=0)UnregisterHotKey(hwnd,101+keyIndex);
            Shell_NotifyIconW(NIM_DELETE,&tray);PostQuitMessage(0);return 0;
        case WM_ERASEBKGND:return 1;
        case WM_PAINT:{
            PAINTSTRUCT ps;HDC dc=BeginPaint(hwnd,&ps);if(active)paint(dc);EndPaint(hwnd,&ps);return 0;
        }
    }
    if(!active)return DefWindowProcW(hwnd,msg,w,l);
    switch(msg){
        case WM_SETCURSOR:SetCursor(LoadCursorW(NULL,hover<0?IDC_CROSS:IDC_HAND));return TRUE;
        case WM_RBUTTONDOWN:act(YG_CANCEL);return 0;
        case WM_LBUTTONDOWN:{
            int item=hideTools?-1:yg_hit(&e,x,y);
            if(item>=0)act(item);
            else{warning=NULL;yg_begin(&e,x,y);if(e.dragging)SetCapture(hwnd);}
            InvalidateRect(hwnd,NULL,FALSE);return 0;
        }
        case WM_MOUSEMOVE:{
            int next=hideTools?-1:yg_hit(&e,x,y);
            if(e.dragging)yg_move(&e,x,y,(w&MK_SHIFT)!=0);
            if(e.dragging||hover!=next){hover=next;InvalidateRect(hwnd,NULL,FALSE);}
            return 0;
        }
        case WM_LBUTTONUP:
            if(e.dragging){
                if(!yg_commit(&e,x,y,(w&MK_SHIFT)!=0)){
                    yg_reset(&e);warning=L"遮盖失败，已重置，请重新框选";
                }
                ReleaseCapture();InvalidateRect(hwnd,NULL,FALSE);
            }
            return 0;
        case WM_CAPTURECHANGED:
            if(e.dragging){e.dragging=false;InvalidateRect(hwnd,NULL,FALSE);}return 0;
        case WM_KEYUP:
            if(w==VK_SPACE){hideTools=false;InvalidateRect(hwnd,NULL,FALSE);}return 0;
        case WM_KEYDOWN:{
            if(l&(1L<<30))return 0;
            bool ctrl=(GetKeyState(VK_CONTROL)&0x8000)!=0;
            if(w==VK_ESCAPE)act(YG_CANCEL);
            if(w==VK_RETURN||(ctrl&&w=='C'))act(YG_COPY);
            if(w==VK_TAB)act(e.solid?YG_RANDOM:YG_SOLID);
            if(w==VK_BACK||(ctrl&&w=='Z'))act((GetKeyState(VK_SHIFT)&0x8000)?-2:YG_UNDO);
            if(ctrl&&w=='Y')act(-2);
            if(w=='R'&&!ctrl)act(YG_RESET);
            if(w==VK_SPACE){hideTools=true;InvalidateRect(hwnd,NULL,FALSE);}
            return 0;
        }
    }
    return DefWindowProcW(hwnd,msg,w,l);
}
int WINAPI WinMain(HINSTANCE h,HINSTANCE old,LPSTR cmd,int show){
    HANDLE mutex=CreateMutexW(NULL,FALSE,L"Local\\YingeCapture_1");
    if(!mutex||GetLastError()==ERROR_ALREADY_EXISTS){
        MessageBoxW(NULL,L"请在任务栏托盘中查找隐格打码。",APP,MB_OK);return 0;
    }
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    HICON icon=LoadIconW(h,MAKEINTRESOURCEW(1));
    if(!icon)icon=LoadIconW(NULL,IDI_APPLICATION);
    WNDCLASSW wc={.lpfnWndProc=proc,.hInstance=h,.hIcon=icon,.hCursor=LoadCursorW(NULL,IDC_CROSS),.lpszClassName=L"YingeCapture"};
    if(!RegisterClassW(&wc))return 1;
    window=CreateWindowExW(WS_EX_TOOLWINDOW,wc.lpszClassName,APP,WS_POPUP,0,0,0,0,NULL,NULL,h,NULL);
    if(!window)return 1;
    restart=RegisterWindowMessageW(L"TaskbarCreated");
    tray.cbSize=sizeof(tray);tray.hWnd=window;tray.uID=1;tray.uFlags=NIF_ICON|NIF_TIP|NIF_MESSAGE;
    tray.uCallbackMessage=TRAY;tray.hIcon=icon;wcscpy(tray.szTip,APP);
    if(!Shell_NotifyIconW(NIM_ADD,&tray)){
        MessageBoxW(NULL,L"无法创建托盘图标，请重试。",APP,MB_OK|MB_ICONWARNING);return 1;
    }
    if(!bindKey((int)setting(L"hotkey")))MessageBoxW(NULL,L"快捷键已被占用，请右击任务栏托盘中的隐格图标更换快捷键。",APP,MB_OK|MB_ICONWARNING);
    else if(!setting(L"help")){help();remember(L"help",1);}
    MSG msg;
    while(GetMessageW(&msg,NULL,0,0)>0){TranslateMessage(&msg);DispatchMessageW(&msg);}
    CloseHandle(mutex);return 0;
}
