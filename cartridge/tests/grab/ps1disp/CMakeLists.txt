cmake_minimum_required(VERSION 3.21)
project(game LANGUAGES C CXX ASM VERSION 1.0.0)

psn00bsdk_add_executable(game GPREL main.c)
psn00bsdk_add_cd_image(iso game iso.xml DEPENDS game system.cnf)
