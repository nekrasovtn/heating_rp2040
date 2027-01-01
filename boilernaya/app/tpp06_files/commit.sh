# Staged files have already been read back by the application.
set -e
cd /data/boilernaya-panel
test -s wifi.conf
test -s first-start
test -s previous-start
test -s program.new
test -s /etc/init.d/.boilernaya-new
sh -n /etc/init.d/.boilernaya-new
chmod 700 program.new
chmod 755 /etc/init.d/.boilernaya-new
if [ -d /tmp/boilernaya-panel ]; then
    test ! -L /tmp/boilernaya-panel
    test ! -L /tmp/boilernaya-panel/staged
    touch /tmp/boilernaya-panel/staged
fi
sync
mv -f program.new program
sync
mv -f /etc/init.d/.boilernaya-new /etc/init.d/S99tuya-app
sync
echo BN_OK
