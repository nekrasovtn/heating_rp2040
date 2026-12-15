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
}
