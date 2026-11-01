// SPDX-License-Identifier: GPL-3.0-or-later
// Bus de sala para netplay: protocolo en docs/netplay.md. Sin nada de PS5: compila también en Mac/Linux (vedanet).
#pragma once
#include <stddef.h>

#define NET_LOCAL_PORT 8046 // emulador -> su VH (sólo 127.0.0.1)
#define NET_PEER_PORT 8047  // VH -> VH host de la sala

// Bucle del bus: no vuelve. Correrlo en su propio hilo.
void net_run(int local_port, int peer_port);
// Estado de la sala en JSON para /api/net: {"listening","role":"none|host|guest","addr","sys","you","players":[{"player","name"}]}.
// Seguro desde otro hilo.
void net_status(char *out, size_t n);
// IP de esta máquina en la red local ("" si no hay red).
void net_lan_ip(char *out, size_t n);
