// SPDX-License-Identifier: GPL-3.0-or-later
// vedanet: el bus de sala de Veda Hub (src/net.c) fuera de la PS5, en Mac/Linux.
// Hace de "VH" para un emulador de PC (GB5 en Mac) y sirve para probar el netplay sin consola.
//   build/vedanet [-l puerto_local] [-p puerto_peer]     (por defecto 8046 y 8047)
#include "net.h"
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(int argc, char **argv) {
  int local = NET_LOCAL_PORT, peer = NET_PEER_PORT;
  for(int i = 1; i + 1 < argc; i += 2) {
    if(!strcmp(argv[i], "-l")) local = atoi(argv[i + 1]);
    else if(!strcmp(argv[i], "-p")) peer = atoi(argv[i + 1]);
  }
  signal(SIGPIPE, SIG_IGN);
  setvbuf(stdout, NULL, _IOLBF, 0);
  printf("[vedanet] %s\n", VH_VERSION);
  net_run(local, peer);
  return 1; // net_run sólo vuelve si no pudo abrir los puertos
}
