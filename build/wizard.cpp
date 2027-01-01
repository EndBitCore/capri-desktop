#include <windows.h>
#include <commctrl.h>
#include <windowsx.h>
#include <string>

// Unicode NSIS plugin ABI. The host owns the stack and keeps this DLL loaded.
struct Stack { Stack* next; wchar_t text[1]; };
static std::wstring pop(Stack** stack) {
    auto entry = *stack;
    *stack = entry->next;
    std::wstring value(entry->text);
    GlobalFree(entry);
    return value;
}
static void push(Stack** stack, int capacity, const wchar_t* text) {
    auto entry = static_cast<Stack*>(GlobalAlloc(GPTR, sizeof(Stack) + capacity * sizeof(wchar_t)));
    lstrcpynW(entry->text, text, capacity);
    entry->next = *stack;
    *stack = entry;
}

namespace {
constexpr COLORREF bg = RGB(14,9,22), panel = RGB(24,17,36), button = RGB(37,26,56);
constexpr COLORREF white = RGB(249,244,253), muted = RGB(186,170,201), black = RGB(8,5,14);
constexpr COLORREF pink = RGB(255,17,85), green = RGB(28,255,124), purple = RGB(114,45,255);
enum Action { Primary=501, Cancel, Minimize, Close, Remove, Keep, Erase, Confirm, Launch };
HWND parent, page, progress;
std::wstring mode, version, folder, profiles;
bool confirmed, erase, launch, working, removing;
int dpi, percent;
HWND hovered;
int px(int n) { return MulDiv(n,dpi,96); }
RECT box(int x,int y,int w,int h) { return {px(x),px(y),px(x+w),px(y+h)}; }

void fill(HDC dc, RECT r, COLORREF color) {
    SetDCBrushColor(dc,color);
    FillRect(dc,&r,static_cast<HBRUSH>(GetStockObject(DC_BRUSH)));
}
void slant(HDC dc, RECT r, COLORREF color, int start=8, int end=8) {
    POINT points[]={{r.left+px(start),r.top},{r.right,r.top},{r.right-px(end),r.bottom},{r.left,r.bottom}};
    auto brush=SelectObject(dc,GetStockObject(DC_BRUSH));
    auto pen=SelectObject(dc,GetStockObject(NULL_PEN));
    SetDCBrushColor(dc,color);
    Polygon(dc,points,4);
    SelectObject(dc,brush);
    SelectObject(dc,pen);
}
void text(HDC dc,RECT r,const std::wstring& value,int size,COLORREF color,int weight=400,
          UINT flags=DT_SINGLELINE|DT_VCENTER, const wchar_t* family=L"Segoe UI") {
    auto font=CreateFontW(-px(size),0,0,0,weight,FALSE,FALSE,FALSE,DEFAULT_CHARSET,
        OUT_DEFAULT_PRECIS,CLIP_DEFAULT_PRECIS,CLEARTYPE_QUALITY,DEFAULT_PITCH,family);
    auto old=SelectObject(dc,font);
    SetBkMode(dc,TRANSPARENT);
    SetTextColor(dc,color);
    DrawTextW(dc,value.c_str(),-1,&r,flags|DT_NOPREFIX);
    SelectObject(dc,old);
    DeleteObject(font);
}
void line(HDC dc,int x,int y,int x2,int y2,COLORREF color) {
    auto pen=CreatePen(PS_SOLID,px(2),color);
    auto old=SelectObject(dc,pen);
    MoveToEx(dc,px(x),px(y),nullptr);
    LineTo(dc,px(x2),px(y2));
    SelectObject(dc,old);
    DeleteObject(pen);
}
constexpr int width=648, height=426;
constexpr UINT centered=DT_SINGLELINE|DT_CENTER|DT_VCENTER;
void drawPage(HDC dc) {
    fill(dc,box(0,0,width,height),bg);
    fill(dc,box(0,0,width,52),black);
    fill(dc,box(0,0,5,height),purple);
    fill(dc,box(0,height-5,width,5),purple);
    slant(dc,box(5,0,182,52),pink,0,19);
    text(dc,box(24,0,78,52),L"CAPRI",23,black,900);
    slant(dc,box(100,15,59,23),black,5,5);
    text(dc,box(100,15,59,23),L"v"+version,13,green,700,centered,L"Consolas");
    text(dc,box(204,0,330,52),removing?L"УДАЛЕНИЕ CAPRI":L"УСТАНОВКА CAPRI",14,muted,700);
    fill(dc,box(5,353,643,68),black);
    fill(dc,box(5,352,643,1),button);
    slant(dc,box(608,405,40,21),green,21,0);
    const bool done=mode==L"done" || mode==L"removed";
    const bool repair=mode==L"repair";
    const wchar_t* title=working?(removing?L"Удаляем Capri…":L"Устанавливаем Capri…"):
        done?(removing?L"Capri удалена":L"Капри готова к запуску"):
        removing?L"Удалить Capri?":repair?L"Обновить Capri?":L"Установить Capri?";
    fill(dc,box(30,80,4,29),done?green:pink);
    text(dc,box(46,70,575,46),title,26,white,800);
    if(working) {
        text(dc,box(31,130,580,28),removing?L"Удаление программы и ярлыков":L"Распаковка и настройка программы",16,muted);
        fill(dc,box(31,186,586,90),panel);
        text(dc,box(50,193,360,40),L"ХОД ВЫПОЛНЕНИЯ",13,white,700);
        text(dc,box(478,193,119,40),std::to_wstring(percent)+L"%",18,green,700,DT_SINGLELINE|DT_RIGHT|DT_VCENTER,L"Consolas");
        fill(dc,box(50,241,548,8),button);
        fill(dc,box(50,241,548*percent/100,8),removing?pink:green);
    } else if(removing && !done) {
        fill(dc,box(31,222,586,77),panel);
        fill(dc,box(31,222,3,77),erase?pink:green);
        text(dc,box(46,224,556,23),L"Программа и ярлыки   ·   "+folder,14,white,500,DT_SINGLELINE|DT_VCENTER|DT_PATH_ELLIPSIS);
        text(dc,box(46,249,556,46),erase?profiles:L"Настройки, заметки и история останутся на компьютере.",14,muted,400,DT_WORDBREAK);
    } else if(done && removing) {
        text(dc,box(31,128,580,60),erase?L"Удаление завершено.":L"Ваши настройки, заметки и история сохранены.",16,muted,400,DT_WORDBREAK);
    } else {
        text(dc,box(31,119,585,43),done?L"Открыть Капри можно из меню «Пуск» или с рабочего стола.":
            repair?L"Мастер заменит файлы программы и сохранит ваши настройки.":
            L"Капри появится в меню «Пуск» и на рабочем столе.",16,muted);
        fill(dc,box(31,177,586,91),panel);
        fill(dc,box(31,177,3,91),green);
        text(dc,box(51,187,538,25),L"ПАПКА ПРОГРАММЫ",13,green,700);
        text(dc,box(51,215,548,44),folder,16,white,400,DT_WORDBREAK|DT_EDITCONTROL|DT_END_ELLIPSIS,L"Consolas");
        if(!done && !repair)
            text(dc,box(31,283,586,32),L"Установка для текущего пользователя Windows",14,muted);
    }
    text(dc,box(31,353,232,68),working?L"ВЫПОЛНЕНИЕ":done?L"ГОТОВО":L"WINDOWS  /  x64",13,done?green:muted,700,DT_SINGLELINE|DT_VCENTER,L"Consolas");
}
void drawButton(const DRAWITEMSTRUCT& item) {
    HDC dc=item.hDC;
    RECT r=item.rcItem;
    int id=item.CtlID;
    bool hover=hovered==item.hwndItem, pressed=item.itemState&ODS_SELECTED;
    bool disabled=item.itemState&ODS_DISABLED;
    wchar_t label[160];
    GetWindowTextW(item.hwndItem,label,160);
    fill(dc,r,id==Primary||id==Cancel||id==Close||id==Minimize?black:bg);
    if(id==Minimize||id==Close) {
        slant(dc,r,hover?button:panel,5,5);
        if(id==Close) {
            line(dc,14,11,26,23,pink);
            line(dc,26,11,14,23,pink);
        } else line(dc,13,19,27,19,white);
    } else if(id==Erase||id==Keep||id==Confirm||id==Launch) {
        bool radio=id==Erase||id==Keep;
        bool selected=id==Erase?erase:id==Keep?!erase:id==Confirm?confirmed:launch;
        COLORREF accent=id==Erase?pink:green;
        if(radio) {
            fill(dc,r,hover?button:panel);
            if(selected) fill(dc,box(0,0,3,43),accent);
        }
        int x=radio?15:0,y=radio?13:9;
        fill(dc,box(x,y,17,17),selected?accent:muted);
        fill(dc,box(x+2,y+2,13,13),selected&&!radio?accent:bg);
        if(selected && radio) fill(dc,box(x+5,y+5,7,7),accent);
        if(selected && !radio) {
            line(dc,x+3,y+8,x+7,y+12,black);
            line(dc,x+7,y+12,x+14,y+4,black);
        }
        r.left=px(x+30);
        text(dc,r,label,15,selected||hover?white:muted,600);
    } else {
        bool primary=id==Primary;
        auto color=disabled?button:primary?(hover?RGB(255,58,112):pink):hover?RGB(59,42,83):button;
        slant(dc,r,color);
        if(pressed) OffsetRect(&r,0,px(2));
        text(dc,r,label,14,disabled?muted:id==Remove?RGB(255,96,144):white,800,centered);
    }
    if(item.itemState&ODS_FOCUS) {
        r=item.rcItem;
        InflateRect(&r,-px(9),-px(4));
        DrawFocusRect(dc,&r);
    }
}


bool requestRemoval;
LRESULT CALLBACK buttonProc(HWND w,UINT msg,WPARAM wp,LPARAM lp,UINT_PTR,DWORD_PTR) {
    if(msg==WM_ERASEBKGND) return TRUE;
    if(msg==WM_PAINT || msg==WM_PRINTCLIENT) {
        PAINTSTRUCT ps{};
        DRAWITEMSTRUCT item{};
        item.hDC=msg==WM_PAINT?BeginPaint(w,&ps):reinterpret_cast<HDC>(wp);
        item.hwndItem=w;
        item.CtlID=GetDlgCtrlID(w);
        GetClientRect(w,&item.rcItem);
        if(!IsWindowEnabled(w)) item.itemState|=ODS_DISABLED;
        if(SendMessageW(w,BM_GETSTATE,0,0)&BST_PUSHED) item.itemState|=ODS_SELECTED;
        if(GetFocus()==w && !(SendMessageW(w,WM_QUERYUISTATE,0,0)&UISF_HIDEFOCUS))
            item.itemState|=ODS_FOCUS;
        drawButton(item);
        if(msg==WM_PAINT) EndPaint(w,&ps);
        return 0;
    }
    if(msg==WM_MOUSEMOVE && hovered!=w) {
        TRACKMOUSEEVENT track{sizeof(track),TME_LEAVE,w,0};
        TrackMouseEvent(&track);
        hovered=w;
        InvalidateRect(w,nullptr,FALSE);
    } else if(msg==WM_MOUSELEAVE) {
        if(hovered==w) hovered=nullptr;
        InvalidateRect(w,nullptr,FALSE);
    } else if(msg==WM_SETCURSOR) {
        SetCursor(LoadCursorW(nullptr,IDC_HAND));
        return TRUE;
    } else if(msg==WM_NCDESTROY) {
        RemoveWindowSubclass(w,buttonProc,1);
    }
    return DefSubclassProc(w,msg,wp,lp);
}

HWND add(Action id,const wchar_t* label,int x,int y,int w,int h) {
    auto rect=box(x,y,w,h);
    HWND control=CreateWindowExW(0,L"BUTTON",label,WS_CHILD|WS_VISIBLE|WS_TABSTOP|BS_OWNERDRAW,
        rect.left,rect.top,rect.right-rect.left,rect.bottom-rect.top,page,
        reinterpret_cast<HMENU>(static_cast<INT_PTR>(id)),GetModuleHandleW(nullptr),nullptr);
    SetWindowSubclass(control,buttonProc,1,0);
    return control;
}

void click(int id) {
    switch(id) {
    case Minimize: ShowWindow(parent,SW_MINIMIZE); return;
    case Close: case Cancel:
        if(mode==L"done" || mode==L"removed") {
            launch=false;
            PostMessageW(parent,WM_COMMAND,IDOK,0);
        } else {
            PostMessageW(parent,WM_CLOSE,0,0);
        }
        return;
    case Remove: requestRemoval=true; [[fallthrough]];
    case Primary:
        if(mode!=L"uninstall" || confirmed)
            PostMessageW(parent,WM_COMMAND,IDOK,0);
        return;
    case Keep: case Erase:
        erase=id==Erase;
        confirmed=false;
        break;
    case Confirm: confirmed=!confirmed; break;
    case Launch: launch=!launch; break;
    }
    if(mode==L"uninstall") EnableWindow(GetDlgItem(page,Primary),confirmed);
    RedrawWindow(page,nullptr,nullptr,RDW_INVALIDATE|RDW_ALLCHILDREN);
}

LRESULT CALLBACK pageProc(HWND w,UINT msg,WPARAM wp,LPARAM lp,UINT_PTR,DWORD_PTR) {
    switch(msg) {
    case WM_ERASEBKGND: return TRUE;
    case WM_PRINTCLIENT:
        drawPage(reinterpret_cast<HDC>(wp));
        return 0;
    case WM_PAINT: {
        PAINTSTRUCT ps;
        auto dc=BeginPaint(w,&ps);
        auto buffer=CreateCompatibleDC(dc);
        auto bitmap=CreateCompatibleBitmap(dc,px(width),px(height));
        auto old=SelectObject(buffer,bitmap);
        drawPage(buffer);
        BitBlt(dc,0,0,px(width),px(height),buffer,0,0,SRCCOPY);
        SelectObject(buffer,old);
        DeleteObject(bitmap);
        DeleteDC(buffer);
        EndPaint(w,&ps);
        return 0;
    }
    case WM_LBUTTONDOWN:
        if(GET_Y_LPARAM(lp)<px(52)) {
            ReleaseCapture();
            SendMessageW(parent,WM_NCLBUTTONDOWN,HTCAPTION,0);
            return 0;
        }
        break;
    case WM_DRAWITEM:
        if(wp>=Primary && wp<=Launch) {
            drawButton(*reinterpret_cast<DRAWITEMSTRUCT*>(lp));
            return TRUE;
        }
        break;
    case WM_COMMAND:
        if(HIWORD(wp)==BN_CLICKED && LOWORD(wp)>=Primary && LOWORD(wp)<=Launch) {
            click(LOWORD(wp));
            return TRUE;
        }
        break;
    case WM_TIMER:
        if(wp==984 && working) {
            // NSIS re-enables Cancel after an aborted installation.
            if(IsWindowEnabled(GetDlgItem(parent,IDCANCEL)) && !GetDlgItem(w,Close))
                add(Close,L"Закрыть",577,9,40,34);
            int range=static_cast<int>(SendMessageW(progress,PBM_GETRANGE,FALSE,0));
            int pos=static_cast<int>(SendMessageW(progress,PBM_GETPOS,0,0));
            int next=range>0?MulDiv(pos,100,range):0;
            if(next!=percent) {
                percent=next;
                InvalidateRect(w,nullptr,FALSE);
            }
            return 0;
        }
        break;
    case WM_NCDESTROY:
        RemoveWindowSubclass(w,pageProc,1);
        break;
    }
    return DefSubclassProc(w,msg,wp,lp);
}

LRESULT CALLBACK frameProc(HWND w,UINT msg,WPARAM wp,LPARAM lp,UINT_PTR,DWORD_PTR) {
    if(msg==WM_ERASEBKGND) {
        fill(reinterpret_cast<HDC>(wp),box(0,0,width,height),bg);
        return TRUE;
    }
    if(msg==WM_NCDESTROY) RemoveWindowSubclass(w,frameProc,1);
    return DefSubclassProc(w,msg,wp,lp);
}

void layout() {
    RECT bounds;
    GetWindowRect(parent,&bounds);
    dpi=GetDpiForWindow(parent);
    SetWindowSubclass(parent,frameProc,1,0);
    int w=px(width),h=px(height),cut=px(16);
    auto style=GetWindowLongW(parent,GWL_STYLE);
    SetWindowLongW(parent,GWL_STYLE,(style & ~(WS_CAPTION|WS_THICKFRAME))|WS_POPUP|WS_MINIMIZEBOX|WS_SYSMENU);
    SetWindowLongW(parent,GWL_EXSTYLE,GetWindowLongW(parent,GWL_EXSTYLE)&
        ~(WS_EX_DLGMODALFRAME|WS_EX_CLIENTEDGE|WS_EX_WINDOWEDGE));
    MONITORINFO mi{};
    mi.cbSize=sizeof(mi);
    GetMonitorInfoW(MonitorFromWindow(parent,MONITOR_DEFAULTTONEAREST),&mi);
    auto area=mi.rcWork;
    int x=max(area.left,min(area.right-w,(bounds.left+bounds.right-w)/2));
    int y=max(area.top,min(area.bottom-h,(bounds.top+bounds.bottom-h)/2));
    SetWindowPos(parent,nullptr,x,y,w,h,SWP_NOZORDER|SWP_NOACTIVATE|SWP_FRAMECHANGED);
    POINT corners[]={{0,0},{w-cut,0},{w,cut},{w,h-cut},{w-cut,h},{cut,h},{0,h-cut}};
    auto shape=CreatePolygonRgn(corners,7,WINDING);
    if(!SetWindowRgn(parent,shape,FALSE)) DeleteObject(shape);
    for(HWND c=GetWindow(parent,GW_CHILD);c;c=GetWindow(c,GW_HWNDNEXT)) {
        if(c==page) continue;
        ShowWindow(c,SW_HIDE);
        // MUI can show the stock navigation buttons again when a section ends.
        int id=GetDlgCtrlID(c);
        if(id>=1 && id<=3)
            SetWindowPos(c,nullptr,-1000,-1000,0,0,SWP_NOSIZE|SWP_NOZORDER|SWP_NOACTIVATE);
    }
    progress=FindWindowExW(page,nullptr,PROGRESS_CLASSW,nullptr);
    for(HWND c=GetWindow(page,GW_CHILD);c;c=GetWindow(c,GW_HWNDNEXT)) ShowWindow(c,SW_HIDE);
    SetWindowSubclass(page,pageProc,1,0);
    SetWindowLongW(page,GWL_STYLE,GetWindowLongW(page,GWL_STYLE)|WS_CLIPCHILDREN);
    SetWindowPos(page,HWND_TOP,0,0,w,h,SWP_NOACTIVATE);
}


void buildControls() {
    hovered=nullptr;
    add(Minimize,L"Свернуть",532,9,40,34);
    if(working) {
        percent=0;
        SetTimer(page,984,80,nullptr);
        return;
    }
    add(Close,L"Закрыть",577,9,40,34);
    if(mode==L"done" || mode==L"removed") {
        if(!removing) add(Launch,L"Запустить Капри",31,282,586,34);
        add(Primary,L"ГОТОВО",445,367,172,40);
    } else {
        add(Cancel,L"ОТМЕНА",310,367,127,40);
        if(removing) {
            add(Keep,L"Сохранить пользовательские данные",31,122,586,43);
            add(Erase,L"Удалить также настройки, заметки и историю",31,171,586,43);
            add(Confirm,L"Подтверждаю удаление выбранных данных",31,307,586,34);
            EnableWindow(add(Primary,L"УДАЛИТЬ",445,367,172,40),FALSE);
        } else {
            if(mode==L"repair") add(Remove,L"УДАЛИТЬ CAPRI",31,282,198,39);
            add(Primary,mode==L"repair"?L"ОБНОВИТЬ":L"УСТАНОВИТЬ",445,367,172,40);
        }
    }
}
} // namespace

extern "C" __declspec(dllexport) void __cdecl Show(HWND hwnd,int,wchar_t*,Stack** stack,void*) {
    // The subclass procedures must outlive the NSIS page callbacks.
    HMODULE self;
    GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_PIN|GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS,
                       reinterpret_cast<LPCWSTR>(&parent),&self);
    parent=hwnd;
    page=reinterpret_cast<HWND>(wcstoul(pop(stack).c_str(),nullptr,10));
    mode=pop(stack);
    version=pop(stack);
    folder=pop(stack);
    profiles=pop(stack);
    working=mode==L"installing" || mode==L"removing";
    removing=mode==L"uninstall" || mode==L"removing" || mode==L"removed";
    if(!IsWindow(page) || GetParent(page)!=parent) return;
    confirmed=requestRemoval=false;
    launch=true;
    if(mode==L"uninstall") erase=false;
    layout();
    buildControls();
    RedrawWindow(page,nullptr,nullptr,RDW_INVALIDATE|RDW_ALLCHILDREN|RDW_UPDATENOW);
}

extern "C" __declspec(dllexport) void __cdecl Choice(HWND,int capacity,wchar_t*,Stack** stack,void*) {
    const wchar_t* result=mode==L"uninstall" ? (!confirmed?L"blocked":erase?L"erase":L"keep")
                          : requestRemoval?L"remove":mode==L"done" && launch?L"launch":L"close";
    push(stack,capacity,result);
}
