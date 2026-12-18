idf_component_register(
    SRCS "led.c"
    INCLUDE_DIRS "."
    REQUIRES mqtt esp_wifi esp_event esp_netif nvs_flash esp_timer esp_driver_ledc esp_driver_gpio json
)
