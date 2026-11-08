cmake_minimum_required(VERSION 3.16)

# Os drivers de peças ficam em components/drivers/<peça>/ (um componente por peça).
# O ESP-IDF só procura componentes um nível abaixo de components/, então
# adicionamos a pasta de drivers explicitamente.
set(EXTRA_COMPONENT_DIRS "${CMAKE_CURRENT_LIST_DIR}/components/drivers")

include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(porta_inteligente)
