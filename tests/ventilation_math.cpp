#include <cassert>
#include <cmath>
#include <limits>

#include "../esphome/boilernaya/ventilation.h"

int main() {
  const float nan = std::numeric_limits<float>::quiet_NaN();

  assert(ventilation::measured_airflow(123.5f) == 123.5f);
  assert(ventilation::measured_airflow(0.0f) == 0.0f);
  assert(std::isnan(ventilation::measured_airflow(-1.0f)));
  assert(std::isnan(ventilation::measured_airflow(nan)));

  assert(ventilation::nominal_airflow(true, 180.0f, 4.0f) == 180.0f);
  assert(ventilation::nominal_airflow(false, 180.0f, 4.0f) == 4.0f);
  assert(ventilation::nominal_airflow(false, 180.0f, 0.0f) == 0.0f);
  assert(std::isnan(ventilation::nominal_airflow(true, 0.0f, 4.0f)));
  assert(std::isnan(ventilation::nominal_airflow(true, -1.0f, 4.0f)));
  assert(std::isnan(ventilation::nominal_airflow(true, nan, 4.0f)));
  assert(std::isnan(ventilation::nominal_airflow(false, 180.0f, -1.0f)));
  assert(std::isnan(ventilation::nominal_airflow(false, 180.0f, nan)));

  assert(ventilation::airflow_for_method("По расходомеру HA", false, 120.0f,
                                        nan, nan, nan, nan) == 120.0f);
  assert(std::isnan(ventilation::airflow_for_method("По расходомеру HA", false,
                                                    nan, 2.0f, 0.02f, 180.0f, 4.0f)));
  assert(ventilation::airflow_for_method("По скорости и сечению", false, nan,
                                        2.0f, 0.02f, nan, nan) == 144.0f);
  assert(std::isnan(ventilation::airflow_for_method("По скорости и сечению", false,
                                                    nan, nan, 0.02f, 300.0f, 5.0f)));
  assert(ventilation::airflow_for_method("По производительности вентилятора", true,
                                         nan, nan, nan, 180.0f, 4.0f) == 180.0f);
  assert(ventilation::airflow_for_method("По производительности вентилятора", false,
                                         nan, nan, nan, 180.0f, 4.0f) == 4.0f);
  assert(std::isnan(ventilation::airflow_for_method("По производительности вентилятора", true,
                                                    nan, nan, nan, 0.0f, 4.0f)));
  assert(std::isnan(ventilation::airflow_for_method("Не выбран", false, 120.0f,
                                                    2.0f, 0.02f, 180.0f, 4.0f)));
  assert(std::isnan(ventilation::airflow_for_method("Неизвестный метод", false, 120.0f,
                                                    2.0f, 0.02f, 180.0f, 4.0f)));

  const float designed_flow = ventilation::airflow_for_method(
      "По скорости и сечению", false, nan, 2.0f, 0.02f, nan, nan);
  assert(std::fabs(designed_flow - 144.0f) < 0.001f);
  assert(std::fabs(ventilation::changes_per_hour(designed_flow, 360.0f) - 0.4f) < 0.00001f);
  assert(std::fabs(ventilation::heating_loss_w(designed_flow, 21.0f, 0.0f) - 1013.04f) < 0.1f);

  assert(ventilation::changes_per_hour(0.0f, 360.0f) == 0.0f);
  assert(std::isnan(ventilation::changes_per_hour(nan, 360.0f)));
  assert(std::isnan(ventilation::changes_per_hour(-1.0f, 360.0f)));
  assert(std::isnan(ventilation::changes_per_hour(144.0f, 0.0f)));
  assert(std::isnan(ventilation::changes_per_hour(144.0f, -1.0f)));
  assert(std::isnan(ventilation::changes_per_hour(144.0f, nan)));

  assert(ventilation::heating_loss_w(0.0f, 21.0f, 0.0f) == 0.0f);
  assert(ventilation::heating_loss_w(144.0f, 10.0f, 10.0f) == 0.0f);
  assert(ventilation::heating_loss_w(144.0f, 0.0f, 10.0f) == 0.0f);
  assert(std::isnan(ventilation::heating_loss_w(nan, 21.0f, 0.0f)));
  assert(std::isnan(ventilation::heating_loss_w(-1.0f, 21.0f, 0.0f)));
  assert(std::isnan(ventilation::heating_loss_w(144.0f, nan, 0.0f)));
  assert(std::isnan(ventilation::heating_loss_w(144.0f, 21.0f, nan)));

  const float no_flow = ventilation::airflow_for_method(
      "Не выбран", false, nan, nan, nan, nan, nan);
  assert(std::isnan(ventilation::changes_per_hour(no_flow, 360.0f)));
  assert(std::isnan(ventilation::heating_loss_w(no_flow, 21.0f, 0.0f)));

  assert(ventilation::has_mode("Импульсный + По присутствию", "По присутствию"));
  assert(!ventilation::has_mode("Импульсный + По присутствию", "По времени"));
  assert(ventilation::humidity_request(61.0f, 60.0f, 5.0f, false));
  assert(ventilation::humidity_request(58.0f, 60.0f, 5.0f, true));
  assert(!ventilation::humidity_request(55.0f, 60.0f, 5.0f, true));
  assert(!ventilation::humidity_request(nan, 60.0f, 5.0f, true));

  auto request = [](const std::string &mode, bool presence, float humidity, bool latched) {
    return ventilation::mode_request(mode, presence, false, humidity, 60.0f, 5.0f,
                                     latched, true, 600, 480, 1320, 1, 10, 20);
  };
  assert(request("По присутствию + По влажности", false, 65.0f, true));
  assert(request("По присутствию + По влажности", true, 50.0f, false));
  assert(!request("По присутствию + По влажности", false, 50.0f, false));
  assert(request("Импульсный + По времени", false, 50.0f, false));
  assert(request("Непрерывно + По времени", false, 50.0f, false));
  assert(!request("Выключено", true, 65.0f, true));

  auto core = ventilation::recovery(-10,0,16,20,4,150,150);
  assert(core.supply_eff == 80 && core.exhaust_eff == 80);
  assert(fabsf(core.recovered-804) < 0.1 && fabsf(core.preheat-502.5) < 0.1);
  assert(fabsf(core.residual-201) < 0.1 && fabsf(core.gross-1507.5) < 0.1);
  assert(std::isnan(ventilation::recovery(20,20,21,22,21,100,100).supply_eff));
  assert(std::isnan(ventilation::recovery(-20,0,16,20,4,0,150).recovered));
  auto uneven = ventilation::recovery(-10,0,16,20,4,100,150);
  assert(uneven.imbalance < -33 && fabsf(uneven.residual-636.5) < 0.1);
  assert(ventilation::recovery(32,32,24,22,30,120,120).recovered < 0);
  assert(ventilation::fan_reference("0–10 В",55) == "5,5 В");
  assert(ventilation::fan_reference("Ступени",78) == "3");
  for (auto mode : {"Водяной с насосом", "Водяной с насосом и клапаном",
                    "Водяной с клапаном", "Водяной без насоса и клапана"}) {
    ventilation::Hrv h;
    const char *packet = "R1,1800000000,-100,-10,160,200,40,1500,1500,350,10,0,999999,600,700";
    assert(!h.read(packet,1800000030,100));
    assert(!h.read(std::string(packet)+",1",1800000001,100));
    assert(h.read(packet,1800000001,100));
    assert(!h.read(packet,1800000002,200));
    h.update(101,mode,0,12);
    assert(h.signal==2 && h.water);
    h.v[h.Inlet] = 0.1;
    h.update(102,mode,0,12);
    assert(h.signal==2);
    h.v[h.Inlet] = 1;
    h.update(103,mode,0,12);
    assert(h.signal==1);
    h.v[h.Contact]=1;
    h.update(105,mode,0,12);
    assert(h.signal==2);
    h.v[h.Return] = 7;
    h.update(110,mode,0,12);
    assert(h.signal==3 && !h.water);
    h.update(111,"Электрический",0,12);
    assert(h.signal==1 && !h.water);
    h.update(41000,mode,0,12);
    assert(!h.signal && std::isnan(h.metrics.recovered));
    h.wired = h.call = true;
    h.update(42000,mode,0,12);
    assert(h.signal==3);
    h.healthy=true;
    h.update(42500,mode,0,12);
    assert(h.signal==2);
    h.update(43000,"Выключено",0,12);
    assert(!h.signal);
  }
}
