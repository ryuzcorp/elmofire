/*
 * Minimal zero-dependency static HTTP/1.1 server for testing Firecracker Containers on Elmofire.
 * Compile statically for baseline x86-64:
 *   cc -O2 -static -march=x86-64 -Wall -Wextra -Werror -o server server.c
 */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

static int scratch_writable(void) {
    int fd = open("/data/.probe", O_CREAT | O_WRONLY | O_TRUNC, 0600);
    if (fd < 0) return 0;
    const char *msg = "ok";
    ssize_t w = write(fd, msg, 2);
    close(fd);
    unlink("/data/.probe");
    return w == 2;
}

int main(void) {
    int port = 8080;
    const char *env_port = getenv("PORT");
    if (env_port && atoi(env_port) > 0 && atoi(env_port) <= 65535) port = atoi(env_port);

    int lfd = socket(AF_INET, SOCK_STREAM | SOCK_CLOEXEC, 0);
    if (lfd < 0) return 1;
    int yes = 1;
    setsockopt(lfd, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_port = htons((uint16_t)port);
    addr.sin_addr.s_addr = htonl(INADDR_ANY);
    if (bind(lfd, (struct sockaddr *)&addr, sizeof(addr)) < 0) return 2;
    if (listen(lfd, 32) < 0) return 3;

    fprintf(stdout, "container-hello listening on :%d\n", port);
    fflush(stdout);

    int writable = scratch_writable();
    for (;;) {
        int cfd = accept4(lfd, NULL, NULL, SOCK_CLOEXEC);
        if (cfd < 0) continue;
        char req[4096];
        ssize_t n = read(cfd, req, sizeof(req) - 1);
        if (n > 0) {
            req[n] = '\0';
            char path[256] = "/";
            char *sp1 = strchr(req, ' ');
            if (sp1) {
                char *sp2 = strchr(sp1 + 1, ' ');
                if (sp2 && sp2 > sp1 + 1) {
                    size_t len = (size_t)(sp2 - sp1 - 1);
                    if (len >= sizeof(path)) len = sizeof(path) - 1;
                    memcpy(path, sp1 + 1, len);
                    path[len] = '\0';
                }
            }
            char body[512];
            int blen = snprintf(
                body, sizeof(body),
                "{\"ok\":true,\"runtime\":\"firecracker\",\"path\":\"%s\",\"scratchWritable\":%s}\n",
                path, writable ? "true" : "false"
            );
            char resp[1024];
            int rlen = snprintf(
                resp, sizeof(resp),
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: %d\r\nConnection: close\r\n\r\n%s",
                blen, body
            );
            (void)write(cfd, resp, (size_t)rlen);
        }
        close(cfd);
    }
}
