    .section .text,"ax",@progbits
    .globl screen_lcd_hook
screen_lcd_hook:
    [--sp] = {rets, r15-r0}
    call screen_spi
    {rets, r15-r0} = [sp++]
    /* Replay the two stock prologue instructions replaced by the jump. */
    [--sp] = {rets, r6-r4}
    r4 = r2
    .globl screen_lcd_resume
screen_lcd_resume:
    .long 0

    .globl screen_clone_hook
screen_clone_hook:
    [--sp] = {r5, r4}
    if (r0 != 4) goto screen_clone_stock
    r5 = 0x3f60
    if (r1 < r5) goto screen_clone_stock
    r5 = 0x3fc0
    if (r1 >= r5) goto screen_clone_stock
    /* r4 is the clone handler's ops table. USB/UART use state 0x12038;
     * their callback cookie points to the kind byte (1 = USB CDC). */
    r5 = [r4+0]
    r4 = [r4+36]
    if (r4 == 0) goto screen_clone_stock
    r4 = b[r4+0] (u)
    if (r4 != 1) goto screen_clone_stock
    r4 = 0x12038
    if (r5 != r4) goto screen_clone_stock
    r0 = r1
    r1 = r2
    r2 = r3
    {r5, r4} = [sp++]
    goto screen_read
screen_clone_stock:
    {r5, r4} = [sp++]
    .globl screen_clone_resume
screen_clone_resume:
    .long 0
