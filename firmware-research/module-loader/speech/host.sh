#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p build/speech
cc -std=c11 -ffunction-sections -Wl,--gc-sections -fno-builtin -O1 -Wall -Werror -Wno-return-type -Wno-missing-field-initializers \
    -g -fsanitize=address,undefined -fno-sanitize-recover=all -fno-omit-frame-pointer -no-pie \
    -Imodules/common -DH9_RADIO_SETTINGS -DH9_RESIDENT_TX -DH9_BASE_41 -DH9_SPEECH \
    speech/bench.c modules/aprs/aprs_tx.c modules/common/flash_pages.c modules/common/speech.c \
    menu-replacement/radio_settings.c menu-replacement/radio_actions_catalog.c \
    menu-replacement/radio_aprs.c menu-replacement/radio_channels.c menu-replacement/radio_battery.c -o build/speech/bench
