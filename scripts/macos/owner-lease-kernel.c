#include <node_api.h>
#include <errno.h>
#include <sys/file.h>
#include <stdint.h>
#include <math.h>
#include <stdio.h>
#include <sys/param.h>
static napi_value take(napi_env env, napi_callback_info info) {
    size_t argc=1; napi_value argv[1], result; double requested;
    if (napi_get_cb_info(env,info,&argc,argv,0,0)!=napi_ok || argc!=1 ||
        napi_get_value_double(env,argv[0],&requested)!=napi_ok ||
        requested<0 || requested>INT32_MAX || !isfinite(requested) || (int32_t)requested!=requested) {
        napi_throw_type_error(env,0,"Expected an open file descriptor"); return 0;
    }
    int rc;
    do { rc=flock((int32_t)requested,LOCK_EX|LOCK_NB); } while (rc==-1 && errno==EINTR);
    if (rc==-1 && errno!=EAGAIN && errno!=EWOULDBLOCK) {
        napi_throw_error(env,"PAIR_FLOCK_FAILED","Could not acquire the kernel lock"); return 0;
    }
    if (napi_get_boolean(env,rc==0,&result)!=napi_ok) return 0;
    return result;
}
static napi_value publish(napi_env env, napi_callback_info info) {
    size_t argc=2, size; napi_value argv[2], result; char src[MAXPATHLEN], dst[MAXPATHLEN];
    if (napi_get_cb_info(env,info,&argc,argv,0,0)!=napi_ok || argc!=2 ||
        napi_get_value_string_utf8(env,argv[0],NULL,0,&size)!=napi_ok || size>=sizeof(src) ||
        napi_get_value_string_utf8(env,argv[0],src,sizeof(src),&size)!=napi_ok ||
        napi_get_value_string_utf8(env,argv[1],NULL,0,&size)!=napi_ok || size>=sizeof(dst) ||
        napi_get_value_string_utf8(env,argv[1],dst,sizeof(dst),&size)!=napi_ok) {
        napi_throw_type_error(env,0,"Expected two bounded paths"); return 0;
    }
    int rc;
    do { rc=renamex_np(src,dst,RENAME_EXCL); } while (rc==-1 && errno==EINTR);
    if (rc==-1 && errno!=EEXIST) {
        napi_throw_error(env,"PAIR_LEASE_PUBLISH_FAILED","Could not publish the new lock marker"); return 0;
    }
    if (napi_get_boolean(env,rc==0,&result)!=napi_ok) return 0;
    return result;
}
NAPI_MODULE_INIT() {
    napi_value fn;
    if(napi_create_function(env,"tryExclusive",NAPI_AUTO_LENGTH,take,0,&fn)!=napi_ok ||
       napi_set_named_property(env,exports,"tryExclusive",fn)!=napi_ok ||
       napi_create_function(env,"publishExclusive",NAPI_AUTO_LENGTH,publish,0,&fn)!=napi_ok ||
       napi_set_named_property(env,exports,"publishExclusive",fn)!=napi_ok) return 0;
    return exports;
}
