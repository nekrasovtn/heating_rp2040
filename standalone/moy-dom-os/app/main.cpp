// Copyright (c) 2026 nekrasovtn. See LICENSE and NOTICE.
#include <QGuiApplication>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQuickWindow>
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

class Shell final: public QWebEngineUrlSchemeHandler {
    Q_OBJECT
    QNetworkAccessManager network;
    const Json account=QJsonDocument::fromJson(readFile(dataDir()+"/home.json")).object();
    const QString server=account["url"].toString();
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
        if(demo || !allowed.match(path).hasMatch() || job->requestUrl().hasQuery()
            || !QList<QByteArray>{"GET","POST","DELETE"}.contains(job->requestMethod())
            || (!path.startsWith("/api/config/") && job->requestMethod()!="GET")){
            job->fail(Job::RequestDenied);return;
        }
        QNetworkRequest req(QUrl(server+path));
        req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::ManualRedirectPolicy);
        req.setRawHeader("Authorization","Bearer "+account["token"].toString().toUtf8());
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
public:
    Shell(){
        QDir().mkpath(dataDir());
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
            Json setup{{"server",server},{"demo",demo},{"version",QString::fromUtf8(readFile(assets+"/version").trimmed())}};
            if(demo)setup["states"]=QJsonDocument::fromJson(readFile(dir()+"/demo.json")).array();
            else setup["token"]=account["token"].toString();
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
    QtWebEngineQuick::initialize();
    QGuiApplication app(argc,argv);
    app.setApplicationName("MoyDom");
    Shell host;
    QQuickWebEngineProfile profile;
    profile.setStorageName("house");
    profile.setOffTheRecord(false);
    profile.setPersistentStoragePath(dataDir()+"/profile");
    profile.setHttpUserAgent(profile.httpUserAgent()+" BoilernayaAndroid/"+
        host.version());
    profile.installUrlSchemeHandler("moy",&host);
    QQmlApplicationEngine engine;
    auto *ctx=engine.rootContext();
    ctx->setContextProperty("osHost",&host);
    ctx->setContextProperty("osProfile",&profile);
    engine.load(QUrl::fromLocalFile(dir()+"/Main.qml"));
    if(engine.rootObjects().isEmpty())return 2;
    auto *window=qobject_cast<QQuickWindow*>(engine.rootObjects().first());
    if(!window)return 3;
    auto size=qEnvironmentVariable("MOY_SIZE").split('x');
    if(size.size()==2)window->resize(size[0].toInt(),size[1].toInt());
    else window->showFullScreen();
    QObject::connect(window,&QQuickWindow::beforeRendering,window,[]{
        if(auto *ctx=QOpenGLContext::currentContext())qInfo()<<"GPU"<<ctx->functions()->glGetString(GL_RENDERER);
    },Qt::ConnectionType(Qt::DirectConnection|Qt::SingleShotConnection));
    if(app.arguments().contains("--capture"))
        QTimer::singleShot(4500,window,[window,&app]{app.exit(window->grabWindow().save("render.png")?0:4);});
    return app.exec();
}
#include "main.moc"
