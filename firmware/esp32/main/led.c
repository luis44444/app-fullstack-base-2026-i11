#include <inttypes.h>
#include <math.h>
#include <stdbool.h>
#include <stdio.h>
#include <string.h>
#include "sdkconfig.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "cJSON.h"
#include "driver/ledc.h"
#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "mqtt_client.h"
#include "nvs_flash.h"

#define TOPIC(suffix) "home/" CONFIG_LED_DEVICE_ID "/" suffix
static const char *TAG = "led";
static esp_mqtt_client_handle_t client;
// Only the MQTT event handler changes these fields; telemetry also runs on that task.
static char session[17];
static uint32_t last_seq;
static int pwm;
static bool subscribed;
static bool connected;
static int64_t uptime(void) { return esp_timer_get_time() / 1000000; }

static void telemetry(void) {
    wifi_ap_record_t ap;
    if (!subscribed || esp_wifi_sta_get_ap_info(&ap) != ESP_OK) return;
    char msg[160];
    snprintf(msg, sizeof(msg), "{\"session\":\"%s\",\"pwm\":%d,\"uptime\":%" PRId64 ",\"rssi\":%d}",
             session, pwm, uptime(), ap.rssi);
    esp_mqtt_client_publish(client, TOPIC("telemetry"), msg, 0, 0, 0);
}

static bool uint_field(cJSON *msg, const char *field, uint32_t max, uint32_t *out) {
    cJSON *v = cJSON_GetObjectItemCaseSensitive(msg, field);
    if (!cJSON_IsNumber(v) || !isfinite(v->valuedouble) || v->valuedouble < 0 ||
        v->valuedouble > max || v->valuedouble != floor(v->valuedouble)) return false;
    *out = (uint32_t)v->valuedouble;
    return true;
}

static void command(esp_mqtt_event_handle_t e) {
    if (e->retain || !subscribed || e->current_data_offset || e->data_len != e->total_data_len ||
        e->data_len <= 0 || e->data_len >= 256 || e->topic_len != strlen(TOPIC("set")) ||
        memcmp(e->topic, TOPIC("set"), e->topic_len)) return;
    char data[256];
    memcpy(data, e->data, e->data_len);
    data[e->data_len] = 0;
    cJSON *msg = cJSON_Parse(data);
    if (!msg) return;
    cJSON *token = cJSON_GetObjectItemCaseSensitive(msg, "session");
    uint32_t seq, percent, until;
    bool valid = cJSON_IsString(token) && strcmp(token->valuestring, session) == 0 &&
        uint_field(msg, "seq", UINT32_MAX, &seq) && seq > 0 && seq >= last_seq &&
        uint_field(msg, "until", UINT32_MAX, &until) && until >= uptime() &&
        uint_field(msg, "pwm", 100, &percent);
    cJSON_Delete(msg);
    if (!valid) return;
    if (seq > last_seq) {
        uint32_t duty = (percent * 1023 + 50) / 100;
        if (ledc_set_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_0, duty) != ESP_OK ||
            ledc_update_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_0) != ESP_OK) return;
        pwm = percent;
        last_seq = seq;
        ESP_LOGI(TAG, "Orden %" PRIu32 ", LED %d%%", seq, pwm);
    }
    char response[160];
    snprintf(response, sizeof(response), "{\"session\":\"%s\",\"seq\":%" PRIu32 ",\"pwm\":%d,\"uptime\":%" PRId64 "}",
             session, last_seq, pwm, uptime());
    esp_mqtt_client_publish(client, TOPIC("state"), response, 0, 1, 0);
}

static void mqtt_event(void *arg, esp_event_base_t base, int32_t id, void *data) {
    switch (id) {
        case MQTT_EVENT_CONNECTED:
            snprintf(session, sizeof(session), "%08" PRIx32 "%08" PRIx32, esp_random(), esp_random());
            last_seq = 0;
            subscribed = false;
            connected = true;
            esp_mqtt_client_subscribe(client, TOPIC("set"), 1);
            break;
        case MQTT_EVENT_SUBSCRIBED:
            // ESP-IDF emite este evento también cuando el broker rechaza la suscripción.
            if (((esp_mqtt_event_handle_t)data)->error_handle->error_type == MQTT_ERROR_TYPE_SUBSCRIBE_FAILED) {
                ESP_LOGW(TAG, "Suscripción rechazada, se reintenta");
                break;
            }
            if (subscribed) break;
            subscribed = true;
            esp_mqtt_client_publish(client, TOPIC("status"), "{\"online\":true}", 0, 1, 1);
            telemetry();
            break;
        case MQTT_EVENT_DATA: command(data); break;
        case MQTT_USER_EVENT:
            // Si el broker rechazó la suscripción (por ejemplo, al arrancar), se reintenta cada 4 s.
            if (connected && !subscribed) esp_mqtt_client_subscribe(client, TOPIC("set"), 1);
            telemetry();
            break;
        case MQTT_EVENT_DISCONNECTED: subscribed = false; connected = false; ESP_LOGW(TAG, "MQTT desconectado"); break;
    }
}

static void wifi_event(void *arg, esp_event_base_t base, int32_t id, void *data) {
    if (base == WIFI_EVENT && (id == WIFI_EVENT_STA_START || id == WIFI_EVENT_STA_DISCONNECTED))
        esp_wifi_connect();
    if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) ESP_LOGI(TAG, "Wi-Fi conectado");
}

void app_main(void) {
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    ESP_ERROR_CHECK(err);
    ledc_timer_config_t timer = { .speed_mode = LEDC_LOW_SPEED_MODE, .timer_num = LEDC_TIMER_0,
        .duty_resolution = LEDC_TIMER_10_BIT, .freq_hz = 5000, .clk_cfg = LEDC_AUTO_CLK };
    ledc_channel_config_t channel = { .gpio_num = CONFIG_LED_OUTPUT_GPIO, .speed_mode = LEDC_LOW_SPEED_MODE,
        .channel = LEDC_CHANNEL_0, .timer_sel = LEDC_TIMER_0, .duty = 0 };
    ESP_ERROR_CHECK(ledc_timer_config(&timer));
    ESP_ERROR_CHECK(ledc_channel_config(&channel));
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    esp_netif_create_default_wifi_sta();
    wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&init));
    ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, wifi_event, NULL));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, wifi_event, NULL));
    wifi_config_t wifi = { .sta = { .ssid = CONFIG_LED_WIFI_SSID, .password = CONFIG_LED_WIFI_PASS } };
    ESP_ERROR_CHECK(esp_wifi_set_storage(WIFI_STORAGE_RAM));
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &wifi));
    ESP_ERROR_CHECK(esp_wifi_start());
    esp_mqtt_client_config_t config = {
        .broker.address.hostname = CONFIG_LED_BROKER, .broker.address.port = CONFIG_LED_PORT,
        .broker.address.transport = MQTT_TRANSPORT_OVER_TCP,
        .credentials.client_id = CONFIG_LED_DEVICE_ID, .credentials.username = CONFIG_LED_DEVICE_ID,
        .credentials.authentication.password = CONFIG_LED_MQTT_PASS,
        .session.keepalive = 15, .session.last_will = { .topic = TOPIC("status"),
            .msg = "{\"online\":false}", .qos = 1, .retain = true }
    };
    client = esp_mqtt_client_init(&config);
    ESP_ERROR_CHECK(esp_mqtt_client_register_event(client, ESP_EVENT_ANY_ID, mqtt_event, NULL));
    ESP_ERROR_CHECK(esp_mqtt_client_start(client));
    for (;;) {
        vTaskDelay(pdMS_TO_TICKS(4000));
        esp_mqtt_event_t event = { .event_id = MQTT_USER_EVENT, .client = client };
        esp_mqtt_dispatch_custom_event(client, &event);
    }
}
