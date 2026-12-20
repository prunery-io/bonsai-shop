TARGET = game
OBJS = main.o
CFLAGS = -O2 -Wall
LIBS = -lpspgu -lpspdisplay -lpspge -lpspctrl
EXTRA_TARGETS = EBOOT.PBP
PSP_EBOOT_TITLE = GU test
PSPSDK = $(shell psp-config --pspsdk-path)
include $(PSPSDK)/lib/build.mak
