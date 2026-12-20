TARGET = game
OBJS = main.o
CFLAGS = -O2 -Wall
LIBS = -lpspdisplay -lpspctrl
EXTRA_TARGETS = EBOOT.PBP
PSP_EBOOT_TITLE = My Game
PSPSDK = $(shell psp-config --pspsdk-path)
include $(PSPSDK)/lib/build.mak
