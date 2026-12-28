// included before every engine file: the engine thinks it has a disk, these keep it in memory
#pragma once
#include <stdio.h>
#include <stdlib.h>

FILE *web_fopen(const char *name, const char *mode);
int web_remove(const char *name);
int web_rename(const char *from, const char *to);
char *web_getenv(const char *name);
void web_exit(const char *message);

#define fopen web_fopen
#define remove web_remove
#define rename web_rename
#define getenv web_getenv
#define M_fopen web_fopen
#define M_remove web_remove

// newer Chocolate Doom has these in headers the engine has its own, older version of
#define PACKED_STRUCT(...) struct __VA_ARGS__ __attribute__((packed))
typedef enum { opl_doom1_1_666, opl_doom2_1_666, opl_doom_1_9 } opl_driver_ver_t;
#define SDL_SwapBE16 __builtin_bswap16
#define SDL_SwapBE32 __builtin_bswap32
#define I_Realloc realloc

// used to show errors with zenity
#define system(command) 0
