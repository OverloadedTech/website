// Chocolate Doom's opl/opl.c and opl/opl_sdl.c cut down to what the page needs: an emulated AdLib
// that gets asked for samples, with the music's timers running on how many it has made so far.
//
// Copyright(C) 2005-2014 Simon Howard, GPL version 2 or later

#include <stdint.h>

#include "opl.h"
#include "opl3.h"
#include "opl_queue.h"

#define GAIN 5.f

static opl3_chip chip;
static opl_callback_queue_t *queue;
static uint64_t now, pause_offset; // microseconds
static int paused, chip_rate;

opl_init_result_t OPL_Init(unsigned int port) {
    queue = OPL_Queue_Create();
    now = pause_offset = 0;
    paused = 0;
    return OPL_INIT_OPL3;
}

void OPL_Shutdown(void) {
    if (queue) OPL_Queue_Destroy(queue);
    queue = 0;
}

void OPL_SetSampleRate(unsigned int rate) {}
void OPL_Lock(void) {}
void OPL_Unlock(void) {}
void OPL_SetPaused(int p) { paused = p; }
void OPL_ClearCallbacks(void) { OPL_Queue_Clear(queue); }

void OPL_AdjustCallbacks(float factor) {
    OPL_Queue_AdjustCallbacks(queue, now - pause_offset, factor);
}

void OPL_SetCallback(uint64_t us, opl_callback_t callback, void *data) {
    OPL_Queue_Push(queue, callback, data, now - pause_offset + us);
}

static void reset(int rate) {
    if (chip_rate != rate) OPL3_Reset(&chip, chip_rate = rate);
}

void OPL_WriteRegister(int reg, int value) {
    reset(chip_rate ? chip_rate : 44100);
    OPL3_WriteRegBuffered(&chip, reg, value);
}

void OPL_InitRegisters(int opl3) {
    for (int r = OPL_REGS_LEVEL; r <= OPL_REGS_LEVEL + OPL_NUM_OPERATORS; r++)
        OPL_WriteRegister(r, 0x3f);
    for (int r = OPL_REGS_ATTACK; r <= OPL_REGS_WAVEFORM + OPL_NUM_OPERATORS; r++)
        OPL_WriteRegister(r, 0);
    for (int r = 1; r < OPL_REGS_LEVEL; r++) OPL_WriteRegister(r, 0);
    OPL_WriteRegister(OPL_REG_WAVEFORM_ENABLE, 0x20);
    OPL_WriteRegister(OPL_REG_FM_MODE, 0x40);
}

void opl_rate(int rate) { reset(rate); }

void opl_mix(float *out, int frames, int rate) {
    while (frames > 0) {
        int n = frames;
        if (queue && !paused && !OPL_Queue_IsEmpty(queue)) {
            uint64_t next = OPL_Queue_Peek(queue) + pause_offset;
            uint64_t wait = next > now ? ((next - now) * rate + OPL_SECOND - 1) / OPL_SECOND : 0;
            if (wait < (uint64_t)n) n = wait;
        }
        for (int i = 0; i < n; i++) {
            int16_t sample[2];
            OPL3_GenerateResampled(&chip, sample);
            *out++ = sample[0] / 32768.f * GAIN;
            *out++ = sample[1] / 32768.f * GAIN;
        }
        frames -= n;

        uint64_t us = (uint64_t)n * OPL_SECOND / rate;
        now += us;
        if (paused) pause_offset += us;
        if (!queue) continue;
        // rounding down can leave the clock a hair before the timer it just waited for
        while (!paused && !OPL_Queue_IsEmpty(queue) &&
               now + 25 >= OPL_Queue_Peek(queue) + pause_offset) {
            opl_callback_t callback;
            void *data;
            if (!OPL_Queue_Pop(queue, &callback, &data)) break;
            callback(data);
        }
    }
}
