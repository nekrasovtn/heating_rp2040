// Home Assistant OAuth for the dedicated screen. Only the short-lived bearer
// is handed to the bundled dashboard. The sign-in view has no panel bindings.
#pragma once
#include <QCryptographicHash>
#include <QDateTime>
#include <QHostAddress>
#include <QKeyEvent>
#include <QPointer>
#include <QRandomGenerator>
#include <QUrlQuery>

class Session {
    const QString file=dataDir()+"/home.json";
    QNetworkAccessManager net;
    QString state, verifier, refresh, profileId;
    qint64 expires=0;
    QList<QPointer<Job>> waiting;
    bool renewing=false, closed=false;
    static QString nonce(){
        QByteArray b(32,Qt::Uninitialized);
        for(int i=0;i<b.size();i+=4){
            const auto v=QRandomGenerator::system()->generate();
            memcpy(b.data()+i,&v,4);
        }
        return QString::fromLatin1(b.toHex());
    }
    static QString base(QString address){
        address=address.trimmed();
        if(address.contains(QRegularExpression(R"([\s\\@])")))return {};
        if(!address.contains("://")){
            const QUrl local("http://"+address,QUrl::StrictMode);
            const QHostAddress ip(local.host());
            if(ip.isPrivateUse() || ip.isLoopback()){
                address="http://"+address;
                if(local.port()<0 && (local.path().isEmpty()||local.path()=="/"))
                    address=local.toString(QUrl::RemovePath)+":8123";
            } else address="https://"+address;
        }
        QUrl u(address,QUrl::StrictMode);
        if(!u.isValid()||u.host().isEmpty()||u.port()==0||u.hasQuery()||u.hasFragment()
           ||!u.userInfo().isEmpty()||(!u.path().isEmpty()&&u.path()!="/"))return {};
        if(u.scheme()=="http"){
            QHostAddress ip(u.host());
            if(!ip.isPrivateUse()&&!ip.isLoopback())return {};
        }else if(u.scheme()!="https")return {};
        if(u.port()==(u.scheme()=="https"?443:80))u.setPort(-1);
        return u.toString(QUrl::RemovePath|QUrl::FullyEncoded);
    }
    QNetworkReply *post(const QString &path,QUrlQuery form){
        QNetworkRequest req(QUrl(server+path));
        req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::ManualRedirectPolicy);
        req.setHeader(QNetworkRequest::ContentTypeHeader,"application/x-www-form-urlencoded");
        req.setTransferTimeout(12000);
        return net.post(req,form.query(QUrl::FullyEncoded).replace("+","%2B").toUtf8());
    }
    bool accept(Json data){
        if(closed)return false;
        const QString key=data["refresh_token"].toString(refresh);
        const QString token=data["access_token"].toString();
        const int ttl=data["expires_in"].toInt();
        if(key.isEmpty()||token.isEmpty()||ttl<1)return false;
        if(key!=refresh){
            QSaveFile f(file);
            const auto bytes=QJsonDocument(Json{{"url",server},{"refresh",key},{"profile",profileId}}).toJson();
            if(!f.open(QIODevice::WriteOnly)||!f.setPermissions(QFile::ReadOwner|QFile::WriteOwner)
               ||f.write(bytes)!=bytes.size()||!f.commit())return false;
            refresh=key;
        }
        bearer=token;
        expires=QDateTime::currentMSecsSinceEpoch()+1000LL*ttl;
        return true;
    }
public:
    QString server,bearer;
    Session(){
        Json saved=QJsonDocument::fromJson(readFile(file)).object();
        server=base(saved["url"].toString());
        profileId=saved["profile"].toString();
        if(!server.isEmpty()&&QRegularExpression("^[0-9a-f]{64}$").match(profileId).hasMatch())
            refresh=saved["refresh"].toString();
        if(refresh.isEmpty())profileId=nonce();
    }
    bool active()const{return !refresh.isEmpty()&&!closed;}
    QString profile()const{return dataDir()+"/house-"+profileId;}
    QString start(QString address){
        server=base(address);
        if(server.isEmpty())return {};
        state=nonce();verifier=nonce();
        const auto challenge=QCryptographicHash::hash(verifier.toLatin1(),QCryptographicHash::Sha256)
            .toBase64(QByteArray::Base64UrlEncoding|QByteArray::OmitTrailingEquals);
        QUrl u(server+"/auth/authorize");
        u.setQuery(QUrlQuery{{"client_id",server+"/"},{"redirect_uri",server+"/moy-dom-os/callback"},
            {"response_type","code"},{"state",state},{"code_challenge",QString::fromLatin1(challenge)},
            {"code_challenge_method","S256"}});
        return u.toString(QUrl::FullyEncoded);
    }
    void cancel(){state.clear();verifier.clear();}
    bool navigate(QUrl url,std::function<void(QString)> finish){
        if(state.isEmpty())return false;
        if(base(url.toString(QUrl::RemoveQuery|QUrl::RemoveFragment|QUrl::RemovePath))!=server){
            cancel();finish("Переход на другой сервер заблокирован. Укажите конечный адрес HA.");return false;
        }
        if(url.path()!="/moy-dom-os/callback")return true;
        QUrlQuery q(url);
        const auto code=q.queryItemValue("code",QUrl::FullyDecoded);
        if(q.allQueryItemValues("state")!=QStringList{state}||q.allQueryItemValues("code").size()!=1||code.isEmpty()){
            cancel();finish("Вход не подтверждён. Попробуйте ещё раз.");return false;
        }
        auto *r=post("/auth/token",{{"client_id",server+"/"},{"grant_type","authorization_code"},
            {"code",QString::fromLatin1(QUrl::toPercentEncoding(code))},{"code_verifier",verifier}});
        const QString attempt=verifier;
        state.clear();
        QObject::connect(r,&QNetworkReply::finished,&net,[this,r,attempt,finish]{
            r->deleteLater();
            if(attempt!=verifier)return;
            cancel();
            bool ok=r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt()==200
                &&accept(QJsonDocument::fromJson(r->read(65536)).object());
            finish(ok?QString():"Не удалось сохранить сеанс. Повторите вход.");
        });
        return false;
    }
    void access(Job *job,std::function<void(Job*,const Json&)> respond){
        if(!active()){job->fail(Job::RequestDenied);return;}
        auto send=[this,respond](Job *j,bool ok,bool invalid){
            Json result{{"invalid",invalid}};
            if(ok){
                result["token"]=bearer;
                result["ttl"]=double(expires-QDateTime::currentMSecsSinceEpoch());
            }
            respond(j,result);
        };
        if(expires>QDateTime::currentMSecsSinceEpoch()+30000){send(job,true,false);return;}
        waiting.append(job);
        if(renewing)return;
        renewing=true;
        auto *r=post("/auth/token",{{"client_id",server+"/"},{"grant_type","refresh_token"},
            {"refresh_token",QString::fromLatin1(QUrl::toPercentEncoding(refresh))}});
        QObject::connect(r,&QNetworkReply::finished,&net,[this,r,send]{
            r->deleteLater();
            renewing=false;
            const int status=r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
            const auto data=QJsonDocument::fromJson(r->read(65536)).object();
            bool ok=status==200&&accept(data);
            bool invalid=(status==400&&data["error"].toString()=="invalid_grant")||status==401||status==403;
            const auto jobs=std::exchange(waiting,{});
            for(auto j:jobs)if(j)send(j,ok&&!closed,invalid);
        });
    }
    bool logout(){
        if(!active()||!QFile::remove(file))return false;
        closed=true;
        bearer.clear();
        auto *r=post("/auth/revoke",{{"token",QString::fromLatin1(QUrl::toPercentEncoding(refresh))}});
        QObject::connect(r,&QNetworkReply::finished,&net,[]{QCoreApplication::exit(42);});
        QTimer::singleShot(3500,&net,[]{QCoreApplication::exit(42);});
        return true;
    }
};
