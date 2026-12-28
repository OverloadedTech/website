// everything between the engine and the page: the wad, keys, pixels, sound effects and saves.
// src/os/apps/Doom.tsx is the other side.

#include <stdbool.h>
#include <stdint.h>
#include <string.h>

#include "d_event.h"
#include "d_main.h"
#include "doomgeneric.h"
#include "i_sound.h"
#include "i_video.h"
#include "m_argv.h"
#include "m_misc.h"
#include "memio.h"
#include "p_saveg.h"
#include "sounds.h"
#include "w_file.h"
#include "w_wad.h"
#include "z_zone.h"

#undef fopen
#undef remove
#undef rename

#define EXPORT(name) __attribute__((export_name(#name)))
#define IMPORT(name) __attribute__((import_module("page"), import_name(#name)))

IMPORT(quit) void page_quit(const char *message, int length);
IMPORT(saved) void page_saved(int slot, const void *data, int length);

void D_DoomMain(void);
void D_DoomFrame(void);
void dg_Create(void);
byte *I_GetPalette(void);
void opl_rate(int rate);
void opl_mix(float *out, int frames, int rate);

static int rate;

// the wad, copied into memory by the page

static uint8_t *wad;
static int wad_size;

extern wad_file_class_t memio_wad_file;

typedef struct {
    wad_file_t wad;
} mem_wad_t;

static wad_file_t *wad_open(char *path) {
    if (strcmp(path, "DOOM1.WAD")) return NULL;
    mem_wad_t *f = Z_Malloc(sizeof *f, PU_STATIC, 0);
    f->wad.file_class = &memio_wad_file;
    f->wad.mapped = NULL;
    f->wad.length = wad_size;
    return &f->wad;
}

static void wad_close(wad_file_t *f) { Z_Free(f); }

static size_t wad_read(wad_file_t *f, unsigned int offset, void *out, size_t length) {
    if (offset >= (unsigned)wad_size) return 0;
    if (length > (size_t)wad_size - offset) length = wad_size - offset;
    memcpy(out, wad + offset, length);
    return length;
}

wad_file_class_t memio_wad_file = {wad_open, wad_close, wad_read};

// files, which is to say saved games

typedef struct {
    char name[128];
    char *data;
    size_t size;
} file_t;

static file_t files[16];

static file_t *file_find(const char *name) {
    for (int i = 0; i < 16; i++)
        if (files[i].name[0] && !strcmp(files[i].name, name)) return &files[i];
    return NULL;
}

static file_t *file_make(const char *name) {
    file_t *f = file_find(name);
    for (int i = 0; !f && i < 16; i++)
        if (!files[i].name[0]) f = &files[i];
    if (!f) return NULL;
    free(f->data);
    memset(f, 0, sizeof *f);
    strncpy(f->name, name, sizeof f->name - 1);
    return f;
}

FILE *web_fopen(const char *name, const char *mode) {
    if (mode[0] == 'w') {
        file_t *f = file_make(name);
        return f ? open_memstream(&f->data, &f->size) : NULL;
    }
    file_t *f = file_find(name);
    return f && f->size ? fmemopen(f->data, f->size, "rb") : NULL;
}

int web_remove(const char *name) {
    file_t *f = file_find(name);
    if (!f) return -1;
    free(f->data);
    memset(f, 0, sizeof *f);
    return 0;
}

// the engine writes a save to a temporary file and renames it once it's complete
int web_rename(const char *from, const char *to) {
    file_t *f = file_find(from);
    if (!f) return -1;
    web_remove(to);
    strncpy(f->name, to, sizeof f->name - 1);
    // to is P_SaveGameFile's own buffer, so compare with the copy
    for (int slot = 0; slot < 6; slot++)
        if (!strcmp(P_SaveGameFile(slot), f->name)) page_saved(slot, f->data, f->size);
    return 0;
}

char *web_getenv(const char *name) { return NULL; }

void web_exit(const char *message) {
    page_quit(message, strlen(message));
    __builtin_trap();
}

// keys

static struct {
    unsigned char code;
    bool down;
} keys[64];
static unsigned key_in, key_out;

EXPORT(key) void web_key(int code, int down) {
    if (key_in - key_out == 64) return;
    keys[key_in % 64].code = code;
    keys[key_in++ % 64].down = down;
}

// once a tic at most, a second one would replace the first
EXPORT(mouse) void web_mouse(int buttons, int dx) {
    event_t event = {.type = ev_mouse, .data1 = buttons, .data2 = dx};
    D_PostEvent(&event);
}

extern boolean menuactive;
extern int messageToPrint, saveStringEnter;

// what keys mean right now: 0 playing, 1 in a menu, 2 typing or answering y/n
EXPORT(mode) int web_mode(void) {
    return saveStringEnter || messageToPrint ? 2 : menuactive ? 1 : 0;
}

int DG_GetKey(int *pressed, unsigned char *code) {
    if (key_in == key_out) return 0;
    *pressed = keys[key_out % 64].down;
    *code = keys[key_out++ % 64].code;
    return 1;
}

void DG_Init(void) {}
void DG_DrawFrame(void) {}
void DG_SetWindowTitle(const char *title) {}
void DG_SleepMs(uint32_t ms) {}

static uint32_t tics;
uint32_t DG_GetTicksMs(void) { return tics * 1000 / 35; }

// sound effects: 8 bit samples from the wad, usually at 11025 Hz

#define CHANNELS 8

static struct {
    const uint8_t *data;
    int length, handle;
    double at, step;
    float left, right;
} channels[CHANNELS];
static int handles;

static boolean sfx_init(boolean prefix) { return true; }
static void sfx_shutdown(void) {}
static void sfx_update(void) {}
static void sfx_cache(sfxinfo_t *sounds, int count) {}

static int sfx_lump(sfxinfo_t *sfx) {
    char name[16];
    if (sfx->link) sfx = sfx->link;
    M_snprintf(name, sizeof name, "ds%s", sfx->name);
    int lump = W_CheckNumForName(name);
    return lump == -1 ? W_GetNumForName("dspistol") : lump;
}

static int sfx_find(int handle) {
    for (int i = 0; i < CHANNELS; i++)
        if (channels[i].data && channels[i].handle == handle) return i;
    return -1;
}

static void sfx_place(int i, int volume, int separation) {
    int l = separation + 2, r = separation - 255;
    channels[i].left = (volume - ((volume * l * l) >> 16)) / 127.f;
    channels[i].right = (volume - ((volume * r * r) >> 16)) / 127.f;
}

static void sfx_params(int handle, int volume, int separation) {
    int i = sfx_find(handle);
    if (i != -1) sfx_place(i, volume, separation);
}

static int sfx_start(sfxinfo_t *sfx, int channel, int volume, int separation) {
    int lump = sfx->lumpnum;
    const uint8_t *data = W_CacheLumpNum(lump, PU_STATIC);
    int hz = data[2] | data[3] << 8;
    channels[channel].data = data + 8;
    channels[channel].length = W_LumpLength(lump) - 8;
    channels[channel].at = 0;
    channels[channel].step = (double)hz / rate;
    sfx_place(channel, volume, separation);
    return channels[channel].handle = ++handles;
}

static void sfx_stop(int handle) {
    int i = sfx_find(handle);
    if (i != -1) channels[i].data = NULL;
}

static boolean sfx_playing(int handle) { return sfx_find(handle) != -1; }

static snddevice_t sfx_devices[] = {SNDDEVICE_SB};

sound_module_t web_sound_module = {
    .sound_devices = sfx_devices,
    .num_sound_devices = 1,
    .Init = sfx_init,
    .Shutdown = sfx_shutdown,
    .GetSfxLumpNum = sfx_lump,
    .Update = sfx_update,
    .UpdateSoundParams = sfx_params,
    .StartSound = sfx_start,
    .StopSound = sfx_stop,
    .SoundIsPlaying = sfx_playing,
    .CacheSounds = sfx_cache,
};

// what the page calls

EXPORT(wad) uint8_t *web_wad(int size) { return wad = malloc(wad_size = size); }

EXPORT(start) void web_start(int sample_rate) {
    // straight into the first level. the menu is one esc away
    static char *args[] = {"doom", "-iwad", "DOOM1.WAD", "-skill", "3", "-warp", "1", "1"};
    myargc = 8;
    myargv = args;
    opl_rate(rate = sample_rate);
    dg_Create();
    D_DoomMain();
}

// room for a save from earlier, the page fills it in
EXPORT(restore) char *web_restore(int slot, int size) {
    file_t *f = file_make(P_SaveGameFile(slot));
    f->size = size;
    return f->data = malloc(size);
}

// one tic, 35 of these a second. returns 320x200 rgba pixels
EXPORT(tic) uint32_t *web_tic(void) {
    static uint32_t pixels[SCREENWIDTH * SCREENHEIGHT];
    tics++;
    D_DoomFrame();
    const uint32_t *palette = (const uint32_t *)I_GetPalette();
    for (int i = 0; i < SCREENWIDTH * SCREENHEIGHT; i++)
        pixels[i] = palette[I_VideoBuffer[i]] | 0xff000000;
    return pixels;
}

// all the left samples, then all the right ones
EXPORT(mix) float *web_mix(int frames) {
    static float music[4096], out[4096];
    if (frames > 2048) frames = 2048;
    opl_mix(music, frames, rate);
    for (int n = 0; n < frames; n++) {
        float left = music[n * 2], right = music[n * 2 + 1];
        for (int i = 0; i < CHANNELS; i++) {
            if (!channels[i].data) continue;
            float sample = (channels[i].data[(int)channels[i].at] - 128) / 128.f;
            left += sample * channels[i].left;
            right += sample * channels[i].right;
            channels[i].at += channels[i].step;
            if (channels[i].at >= channels[i].length) channels[i].data = NULL;
        }
        out[n] = left > 1 ? 1 : left < -1 ? -1 : left;
        out[frames + n] = right > 1 ? 1 : right < -1 ? -1 : right;
    }
    return out;
}
