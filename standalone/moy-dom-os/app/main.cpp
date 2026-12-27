// Copyright (c) 2026 nekrasovtn. See LICENSE and NOTICE.
#include <QGuiApplication>
#include <atomic>
#include <chrono>
#include <memory>
#include "frame_time.h"
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQuickWindow>
#include <QSGRendererInterface>
#include <QQuickWebEngineProfile>
#include <QWebEngineUrlScheme>
#include <QWebEngineUrlSchemeHandler>
#include <QWebEngineUrlRequestJob>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QBuffer>
#include <QFile>
#include <QDir>
#include <QJsonObject>
#include <QJsonArray>
#include <QJsonDocument>
#include <QRegularExpression>
#include <QSaveFile>
#include <QTimer>
#include <QScreen>
#include <QOpenGLContext>
#include <QOpenGLFunctions>

static QByteArray readFile(const QString &name) {
    QFile f(name);
    if (!f.open(QIODevice::ReadOnly)) return {};
    return f.read(12*1024*1024);
}
static bool writeFile(const QString &path,QByteArray bytes) {
    QSaveFile f(path);
    return f.open(QIODevice::WriteOnly) && f.write(bytes)==bytes.size() && f.commit();
}
static QString dir() {return QCoreApplication::applicationDirPath();}
static QString dataDir(){return qEnvironmentVariable("MOY_DATA",QDir::homePath()+"/.local/share/moy-dom-os");}
static QString releaseDir(){return qEnvironmentVariable("MOY_RELEASES","/var/lib/moy-dom-releases");}
static const QString prefix="/boilernaya-android/";
static const QUrl entry("moy://panel"+prefix+"index.html");
using Job=QWebEngineUrlRequestJob;
using Json=QJsonObject;

#include "session.h"

// Install the first direct slot before QML constructs the WebEngine child.
// Qt 6.8.2 calls waitForTexture() inside its own beforeRendering slot.
// The second marker is connected only after the dashboard reports ready.
// This measures the whole chain of intervening slots, not a GPU timestamp.
class PanelWindow : public QQuickWindow {
    Q_OBJECT
    bool armed=false;
public:
    static FrameTime::Time micros(){
        using namespace std::chrono;
        return duration_cast<microseconds>(steady_clock::now().time_since_epoch()).count();
    }
    struct Bracket { FrameTime::Time enter=0,leave=0; };
    const std::shared_ptr<Bracket> bracket=std::make_shared<Bracket>();
    PanelWindow(){
        connect(this,&QQuickWindow::beforeRendering,this,[b=bracket]{
            b->enter=micros();
            b->leave=0;
        },Qt::DirectConnection);
    }
    Q_INVOKABLE void armIntervals(){
        if (armed) return;
        armed=true;
        connect(this,&QQuickWindow::beforeRendering,this,[b=bracket]{
            b->leave=micros();
        },Qt::DirectConnection);
    }
};

class Shell final: public QWebEngineUrlSchemeHandler {
    Q_OBJECT
    QNetworkAccessManager network;
    Session session;
    const bool demo=QCoreApplication::arguments().contains("--demo");
    QString assets=dir()+"/assets";
    QByteArray revision;
    bool loaded=false;
    bool trial=false;
    static void send(Job *job,const QByteArray &type,const QByteArray &body){
        QBuffer *buf=new QBuffer(job);buf->setData(body);buf->open(QIODevice::ReadOnly);
        job->setAdditionalResponseHeaders({{"Cache-Control","no-store"},{"X-Content-Type-Options","nosniff"}});
        job->reply(type,buf);
    }
    void api(Job *job) {
        const auto path=job->requestUrl().path();
        static const QRegularExpression allowed("^/api/(config/script/config/[a-z0-9_]+|(?:image|camera)_proxy/[a-z0-9_.]+)$");
        if(demo || !session.active() || session.bearer.isEmpty() || !allowed.match(path).hasMatch() || job->requestUrl().hasQuery()
            || !QList<QByteArray>{"GET","POST","DELETE"}.contains(job->requestMethod())
            || (!path.startsWith("/api/config/") && job->requestMethod()!="GET")){
            job->fail(Job::RequestDenied);return;
        }
        QNetworkRequest req(QUrl(session.server+path));
        req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::ManualRedirectPolicy);
        req.setRawHeader("Authorization","Bearer "+session.bearer.toUtf8());
        req.setHeader(QNetworkRequest::ContentTypeHeader,"application/json");
        req.setTransferTimeout(15000);
        QByteArray payload;
        if(job->requestBody())payload=job->requestBody()->read(1024*1024);
        auto *r=network.sendCustomRequest(req,job->requestMethod(),payload);
        connect(job,&QObject::destroyed,r,&QObject::deleteLater);
        connect(r,&QNetworkReply::finished,job,[r,job]{
            const int code=r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
            QByteArray mime=r->header(QNetworkRequest::ContentTypeHeader).toByteArray().split(';').first();
            if(code<200 || code>=300 || (mime!="application/json" && mime!="image/jpeg" && mime!="image/png" && mime!="image/webp"))
                job->fail(Job::RequestFailed);
            else send(job,mime,r->readAll());
        });
    }
    QByteArray checkedId(const QString &path) const {
        const auto id=readFile(path).trimmed();
        if(id.size()!=64 || !QRegularExpression("^[a-f0-9]{64}$").match(QString::fromLatin1(id)).hasMatch()
           || !QFile::exists(releaseDir()+"/"+QString::fromLatin1(id)+"/index.html"))return {};
        return id;
    }
    QByteArray pending() const {
        auto id=checkedId(releaseDir()+"/current");
        if(id.isEmpty() || readFile(dataDir()+"/rejected")==id)
            return checkedId(dataDir()+"/ready");
        return id;
    }
    void selectRelease(QByteArray id) {
        revision=id;
        assets=id.isEmpty()?dir()+"/assets":releaseDir()+"/"+QString::fromLatin1(id);
    }
    FrameTime frames;
    std::atomic<int> scrollY{0};
public:
    // -1 when not supported. Only the GUI thread changes the preference.
    std::atomic<int> policy{-1};
    Q_INVOKABLE int submitMode() const { return policy.load(); }
    Q_INVOKABLE bool changeSubmit(bool early) {
        if (submitMode()<0) return false;
        if (!demo && !writeFile(dataDir()+"/gpu-submit",early?"early":"standard")) return false;
        policy.store(early ? 1 : 0);
        qInfo()<<"MoyDom early GPU submit:"<<early;
        return true;
    }
    void monitor(QQuickWindow *window) {
        // These connections run on the render thread. Never access QML here.
        struct Marks { FrameTime::Time sync=0,pass=0,rendered=0,submitted=0; int y=0; };
        auto m=std::make_shared<Marks>();
        // Previous releases use a plain Window during an interrupted update.
        auto panel=qobject_cast<PanelWindow*>(window);
        auto b=panel ? panel->bracket : std::make_shared<PanelWindow::Bracket>();
        connect(window,&QQuickWindow::beforeSynchronizing,window,[this,m]{
            m->sync=PanelWindow::micros();
            m->pass=m->rendered=m->submitted=0;
            m->y=scrollY.load(std::memory_order_relaxed);
        },Qt::DirectConnection);
        connect(window,&QQuickWindow::beforeRenderPassRecording,window,[m]{
            m->pass=PanelWindow::micros();
        },Qt::DirectConnection);
        connect(window,&QQuickWindow::afterRendering,window,[this,window,m]{
            m->rendered=PanelWindow::micros();
            if (policy.load()!=1 || !m->pass) return;
            auto *gl=QOpenGLContext::currentContext();
            if (!gl || !gl->isValid()) return;
            // Qt 6.8 GLES replays the recorded scene in beginExternalCommands.
            // Flush that batch before EGLFS waits for the previous KMS flip.
            // Qt still owns the swap, presentation fences and GBM buffers.
            window->beginExternalCommands();
            gl->functions()->glFlush();
            window->endExternalCommands();
            m->submitted=PanelWindow::micros();
        },Qt::DirectConnection);
        connect(window,&QQuickWindow::frameSwapped,window,[this,m,b]{
            frames.swap(m->sync,b->enter,b->leave,m->pass,m->rendered,PanelWindow::micros(),m->y,m->submitted);
        },Qt::DirectConnection);
    }
    Q_INVOKABLE void scrollPosition(double y){
        scrollY.store(qRound(y*100),std::memory_order_relaxed);
    }
    Q_INVOKABLE void windowGesture(double ageMs, double durationMs){
        if (!(ageMs>=0 && ageMs<5000 && durationMs>=180 && durationMs<=10000)) return;
        const auto until=PanelWindow::micros()-qRound64(ageMs*1000);
        frames.windowGesture(until-qRound64(durationMs*1000),until);
    }
    Q_INVOKABLE QVariantList frameStats(){
        const auto s=frames.read(PanelWindow::micros());
        auto ms=[](FrameTime::Time t){return int((t+500)/1000);};
        if (s.early!=(submitMode()==1)) return {0,0,0,0,false};
        QVariantList values{s.fps,ms(s.gap),s.scrollFps,ms(s.scrollGap),s.windowOnly};
        if (s.complete) {
            for (int i=0;i<6;++i) values.append(ms(s.longest[i]));
            if (s.averaged) {
                for (int i=0;i<6;++i) values.append(ms(s.mean[i]));
                values.append(s.intervals);
                if (s.early) {
                    values.append(s.mean[6]/1000.0);
                    values.append((s.mean[5]-s.mean[6])/1000.0);
                }
            }
        }
        return values;
    }
    // A previous Main.qml may still be mounted during an interrupted update.
    Q_INVOKABLE bool switchRaster() const { return false; }
    Shell(){
        QDir().mkpath(dataDir());
        // Discard any one-shot request left by the old mixed rendering test.
        QFile::remove(dataDir()+"/raster-once");
        // An interrupted trial must not loop on a crashing renderer.
        const auto last=checkedId(dataDir()+"/attempt");
        if(!last.isEmpty() && last!=readFile(dataDir()+"/ready"))
            writeFile(dataDir()+"/rejected",last);
        QFile::remove(dataDir()+"/attempt");
        const auto next=pending();
        if(!next.isEmpty()){
            selectRelease(next);
            trial=readFile(dataDir()+"/ready")!=revision;
            if(trial && !writeFile(dataDir()+"/attempt",revision)){
                trial=false;selectRelease(checkedId(dataDir()+"/ready"));
            }
        }
    }
    QString profileDir()const{return demo?dataDir()+"/demo-profile":session.profile();}
    Q_INVOKABLE bool signedIn()const{return demo||session.active();}
    Q_INVOKABLE QString address()const{return session.server;}
    Q_INVOKABLE QString signIn(QString address){return signedIn()?QString():session.start(address);}
    Q_INVOKABLE void cancel(){session.cancel();}
    Q_INVOKABLE bool navigate(QUrl url){
        return session.navigate(url,[this](QString error){
            QTimer::singleShot(0,this,[this,error]{emit loginDone(error);});
        });
    }
    Q_SIGNAL void loginDone(QString error);
    Q_INVOKABLE void typeKey(QString text){
        QPointer<QObject> target=QGuiApplication::focusObject();
        if(!target)return;
        int key=0;
        if(text=="⌫"){key=Qt::Key_Backspace;text.clear();}
        else if(text=="↵"){key=Qt::Key_Return;text="\r";}
        else if(text=="⇥"){key=Qt::Key_Tab;text="\t";}
        else if(text.size()==1&&text.front().unicode()<128)key=text.front().toUpper().unicode();
        QKeyEvent press(QEvent::KeyPress,key,Qt::NoModifier,text);
        QCoreApplication::sendEvent(target,&press);
        QKeyEvent release(QEvent::KeyRelease,key,Qt::NoModifier,text);
        if(target)QCoreApplication::sendEvent(target,&release);
    }
    QString version() const { return QString::fromUtf8(readFile(assets+"/version").trimmed()); }
    Q_INVOKABLE bool newer() const {const auto id=pending();return !id.isEmpty() && id!=revision;}
    Q_INVOKABLE bool testing() const {return trial;}
    Q_INVOKABLE void healthy(){
        if(loaded)return;
        if(trial){
            if(!writeFile(dataDir()+"/ready",revision))return;
            QFile::remove(dataDir()+"/attempt");trial=false;
        }
        loaded=writeFile(dataDir()+"/screen-ready",version().toUtf8());
        qInfo()<<"UI ready"<<version();
    }
    Q_INVOKABLE void reject(){
        if(trial && writeFile(dataDir()+"/rejected",revision)) QCoreApplication::exit(42);
    }
    void requestStarted(Job *job) override {
        const auto u=job->requestUrl();
        const auto from=job->initiator();
        if(u.scheme()!="moy" || u.host()!="panel" ||
           (u!=entry && (from.scheme()!="moy" || from.host()!="panel"))){
            job->fail(Job::RequestDenied);return;
        }
        const auto path=u.path();
        if(path=="/session" && !demo && job->requestMethod()=="GET"){
            session.access(job,[](Job *j,const Json &result){
                send(j,"application/json",QJsonDocument(result).toJson(QJsonDocument::Compact));
            });
            return;
        }
        if(path=="/logout" && !demo && job->requestMethod()=="POST"){
            if(session.logout())send(job,"application/json","{}");
            else job->fail(Job::RequestFailed);
            return;
        }
        if(path.startsWith("/api/")) {api(job);return;}
        const QString file=path.mid(prefix.size());
        if(!path.startsWith(prefix) || !QRegularExpression("^[A-Za-z0-9_-]+[.][a-zA-Z0-9]+$").match(file).hasMatch()
           || job->requestMethod()!="GET") {job->fail(Job::RequestDenied);return;}
        static const QMap<QString,QByteArray> types={{"js","application/javascript"},{"html","text/html"},{"woff2","font/woff2"},
            {"png","image/png"},{"svg","image/svg+xml"},{"txt","text/plain"},{"md","text/plain"},{"json","application/json"},
            {"webmanifest","application/manifest+json"},{"css","text/css"}};
        const auto type=types.value(file.section('.',-1));
        QByteArray contents=readFile(assets+"/"+file);
        if(contents.isEmpty()||type.isEmpty()){job->fail(Job::UrlNotFound);return;}
        if(file=="session.js") contents=readFile(dir()+"/platform.js");
        if(file=="connect.js"){
            Json setup{{"server",session.server},{"demo",demo},{"version",QString::fromUtf8(readFile(assets+"/version").trimmed())}};
            if(demo)setup["states"]=QJsonDocument::fromJson(readFile(dir()+"/demo.json")).array();
            QByteArray bridge="("+readFile(dir()+"/bridge.js")+"\n)("+QJsonDocument(setup).toJson(QJsonDocument::Compact)+");\n";
            if(demo)contents=bridge;
            else contents=bridge+contents;
        }
        send(job,type,contents);
    }
};

int main(int argc,char **argv){
    QWebEngineUrlScheme scheme("moy");
    scheme.setSyntax(QWebEngineUrlScheme::Syntax::Host);
    scheme.setFlags(QWebEngineUrlScheme::FetchApiAllowed|QWebEngineUrlScheme::CorsEnabled);
    QWebEngineUrlScheme::registerScheme(scheme);
    // Our EGLFS shell only draws a flat opaque web texture and a 2D
    // counter. This affects the Qt window, not Chromium's WebGL buffers.
    if (qgetenv("QT_QPA_PLATFORM")=="eglfs" && !qEnvironmentVariableIsSet("MOY_KEEP_DEPTH")) {
        qputenv("QSG_NO_DEPTH_BUFFER","1");
        qputenv("QSG_NO_STENCIL_BUFFER","1");
    }

    QtWebEngineQuick::initialize();
    QGuiApplication app(argc,argv);
    app.setApplicationName("MoyDom");
    qmlRegisterType<PanelWindow>("Moy.Panel",1,0,"PanelWindow");
    Shell host;
    QQuickWebEngineProfile profile;
    profile.setStorageName("house");
    profile.setHttpCacheType(QQuickWebEngineProfile::MemoryHttpCache);
    profile.setOffTheRecord(false);
    profile.setPersistentStoragePath(host.profileDir());
    profile.setHttpUserAgent(profile.httpUserAgent()+" BoilernayaAndroid/"+
        host.version());
    profile.installUrlSchemeHandler("moy",&host);
    QQmlApplicationEngine engine;
    auto *ctx=engine.rootContext();
    ctx->setContextProperty("osHost",&host);
    ctx->setContextProperty("cpuRasterTrial",false); // Compatibility with Alpha 3 Raster.
    ctx->setContextProperty("osProfile",&profile);
    engine.load(QUrl::fromLocalFile(dir()+"/Main.qml"));
    if(engine.rootObjects().isEmpty())return 2;
    auto *window=qobject_cast<QQuickWindow*>(engine.rootObjects().first());
    if(!window)return 3;
    host.monitor(window);
    auto size=qEnvironmentVariable("MOY_SIZE").split('x');
    if(size.size()==2)window->resize(size[0].toInt(),size[1].toInt());
    else window->showFullScreen();
    const bool kms=app.platformName()=="eglfs" && qgetenv("QT_QPA_EGLFS_INTEGRATION")=="eglfs_kms";
    const bool test=app.arguments().contains("--demo") && app.arguments().contains("--test-early-submit");
    const bool early=test || readFile(dataDir()+"/gpu-submit")!="standard";
    QObject::connect(window,&QQuickWindow::beforeRendering,window,[window,&host,kms,test,early]{
        // Query the live Qt scene graph context on its render thread.
        auto *context=QOpenGLContext::currentContext();
        if(!context)return;
        auto get=[context](GLenum name){
            return QString::fromLatin1(reinterpret_cast<const char*>(context->functions()->glGetString(name)));
        };
        qInfo()<<"MoyDom Qt depth/stencil:"<<context->format().depthBufferSize()
               <<context->format().stencilBufferSize();
        const auto renderer=get(GL_RENDERER);
        const auto version=get(GL_VERSION);
        if(renderer.isEmpty())return;
        qInfo().noquote()<<"MoyDom Qt renderer:"<<renderer<<"|"<<version;
        if (window->rendererInterface()->graphicsApi()==QSGRendererInterface::OpenGL &&
            (test || (kms && renderer.contains("Mali-G31") && renderer.contains("Panfrost")))) {
            host.policy.store(early ? 1 : 0);
            qInfo()<<"MoyDom early GPU submit:"<<early<<"Qt swap interval:"<<context->format().swapInterval();
        }
        QMetaObject::invokeMethod(window,[window,renderer,version]{
            window->setProperty("driverVersion",version);
            window->setProperty("driverName",renderer);
        },Qt::QueuedConnection);
    },Qt::ConnectionType(Qt::DirectConnection|Qt::SingleShotConnection));
    if(app.arguments().contains("--capture"))
        QTimer::singleShot(4500,window,[window,&app]{app.exit(window->grabWindow().save("render.png")?0:4);});
    return app.exec();
}
#include "main.moc"
