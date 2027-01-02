// Every exported Next action, inline action, UI route and form command is
// indexed by its source. Account and device secrets belong in Pixea.
export const actions = {
  customer: {
    "app/[locale]/auth/actions": { saveAccountAction: "update_account" },
    "app/(delivery)/[locale]/gallery/[id]/print": {
      printSelection: "print_selection",
      sendSelection: "send_selection",
    },
    "app/[locale]/order/actions": {
      placeOrder: "checkout",
      recoverOrder: "recover_order",
    },
    "app/[locale]/receipt/[id]/page": {
      checkPayment: "receipt",
      respond: "feedback",
      revoke: "withdraw_feedback",
      reorder: "reorder",
    },
    "shop/cart/actions": {
      getCurrentCartItemCountAction: "cart",
      stageUploadsAction: "upload_photo",
      addFileToCartItemAction: "upload_photo",
      removeFileFromCartItemAction: "remove_photo",
      saveCartItemConfigurationAction: "set_option",
      saveCartItemSizeAction: "set_size",
      savePiecesAction: "set_copies",
      switchProductAction: "switch_product",
      removeCartItemAction: "remove_item",
      removeNumberedFileAction: "remove_photo",
      saveCropAction: "set_crop",
    },
    "shop/cart/instructions": {
      suggest: "print_instructions",
      saveNote: "print_note",
      confirmSettings: "confirm_settings",
      confirmOrder: "confirm_settings",
    },
    "shop/cart/mix": {
      mixSizesAction: "mix_sizes",
      batchCopiesAction: "batch_copies",
      undoPrintAction: "undo_print",
    },
    "shop/corrections/actions": { reviewCorrection: "respond_to_correction" },
    "shop/inquiry": { sendInquiry: "ask_shop" },
    "shop/reply": { reply: "reply_to_shop" },
    "app/api/corrections/[id]/route": {
      GET: "correction_draft",
      PUT: "correction_upload",
    },
    "app/api/gallery/[id]/route": {
      POST: "open_invitation",
      GET: "shared_photos download_selection gallery_preview",
    },
    "app/api/invoices/[order]/[id]/route": { GET: "receipt" },
    "app/api/order-intent/route": { POST: "print_instructions" },
    "app/api/phone/route": { GET: "print_item" },
    "app/api/s3/[segment]/route": {
      GET: "print_item",
      POST: "upload_photo",
      PUT: "upload_photo",
      DELETE: "upload_photo",
    },
    "app/api/s3/thumbnail/[...key]/route": { GET: "crop_preview" },
    "app/api/connections/route": {
      GET: "checkout_draft shared_photos",
      POST: "save_checkout_draft save_favourites open_invitation",
    },
  },
  studio: {
    "app/[locale]/gallery/actions": {
      createGallery: "create_gallery",
      manage: "edit_gallery manage_gallery",
    },
    "studios/actions": {
      createGallery: "create_gallery",
      manage: "edit_gallery manage_gallery",
      reservePhotos: "upload_photo",
      saveDetails: "edit_gallery",
      movePhotos: "edit_gallery",
      removePhotos: "manage_gallery",
    },
    "studios/selection-actions": {
      markSelection: "finish_selection",
      editDetails: "edit_gallery",
      groupPhotos: "edit_gallery",
      dropPhotos: "manage_gallery",
    },
    "studios/brand": {
      saveStudio: "save_studio",
      suggestBrand: "suggest_brand",
      suggestStyles: "suggest_brand",
    },
    "app/api/gallery/[id]/route": {
      GET: "gallery gallery_preview",
      PUT: "upload_photo",
    },
    "app/api/studio/logo/route": { GET: "studio" },
    "app/[locale]/gallery/manage/[id]/page": {
      "operation:rename": "edit_gallery",
      "operation:extend": "manage_gallery",
      "operation:share": "manage_gallery",
      "operation:remove": "manage_gallery",
    },
    "app/[locale]/gallery/manage/[id]/confirm": {
      "operation:stop": "manage_gallery",
    },
  },
  admin: {
    "app/[locale]/orders/accounting/actions": {
      exportMonth: "export_month",
      markMonthSent: "mark_month_sent",
    },
    "app/[locale]/orders/[id]/page": {
      recordCancellation: "cancel_order",
      toggleHold: "set_photo_hold",
    },
    "app/[locale]/orders/attention/page": { resolveInbound: "resolve_inbound" },
    "app/[locale]/orders/messages/inbox": {
      resolve: "resolve_support",
      reviewed: "resolve_support",
    },
    "app/[locale]/orders/feedback/form": {
      "action:publish": "moderate_feedback",
      "action:hide": "moderate_feedback",
    },
    "app/[locale]/users/[id]/prices": { "action:remove": "customer_price" },
    "app/[locale]/products/actions": {
      saveProductAction: "save_product",
      generateProductDraftAction: "draft_product",
      deleteProductAction: "delete_product",
      arrangeProducts: "arrange_products",
      showProduct: "show_product",
    },
    "app/[locale]/users/actions": {
      addCustomerAction: "add_customer",
      saveUserAction: "save_user",
      deleteUserAction: "delete_user",
    },
    "shop/corrections/actions": { requestCorrection: "request_correction" },
    "shop/invoices/actions": {
      confirmIssue: "issue_invoice",
      resend: "invoice_delivery",
      reviewDelivery: "invoice_delivery",
    },
    "shop/messages": {
      history: "message_history",
      send: "send_message",
      resolveInbound: "resolve_inbound",
    },
    "shop/moderation": {
      review: "moderate_feedback",
      labelFeedback: "label_feedback",
    },
    "shop/production": {
      advanceMany: "update_order",
      cancelOrder: "cancel_order",
      holdOrder: "set_photo_hold",
      markRead: "resolve_replies",
      update: "update_order",
      verify: "outbox",
      retry: "outbox",
      resolve: "outbox",
    },
    "shop/stock-actions": { changeStockAction: "change_stock" },
    "shop/dispatch-actions": {
      packAction: "update_dispatch",
      unpackAction: "update_dispatch",
      handOverAction: "update_dispatch",
      deliveredAction: "update_dispatch",
    },
    "shop/print-actions": {
      startPrints: "update_production",
      finishPrint: "update_production",
      movePrintedOrder: "update_production",
      reopenPrint: "update_production",
      reportPrint: "update_production",
      finishReprintAction: "update_production",
    },
    "shop/postpone-actions": { postponeProblems: "postpone_problems" },
    "shop/record-materials": { recordMaterials: "record_materials" },
    "shop/refunds/actions": { changeRefund: "refund" },
    "shop/reward-policy": { saveFeedbackPolicy: "save_reward_policy" },
    "shop/save-price": { saveCustomerPrice: "customer_price" },
    "shop/search-orders": { findOrders: "search_orders" },
    "shop/settings/preference-actions": {
      savePreferenceAction: "save_shop_setting",
    },
    "shop/settings/delivery": { saveDelivery: "save_delivery_settings" },
    "shop/settings/actions": {
      checkDetails: "check_shop_details",
      saveDetails: "save_shop_details",
    },
    "shop/settlement": { settleOrder: "record_payment" },
    "shop/payment-actions": { remindPayment: "remind_payment" },
    "shop/transfer-actions": {
      review: "review_transfer",
      findOrder: "bank_transfer",
      confirmLink: "link_transfer",
    },
    "app/api/staff/counts/route": {
      GET: "attention pending_orders production_queue dispatch_queue support_inbox",
    },
    "app/api/staff/feedback/route": { GET: "feedback_report" },
    "shop/staff-note-actions": { saveNote: "save_team_note" },
    "app/api/staff/customers/route": { GET: "users" },
    "app/api/staff/orders/route": { GET: "pending_orders order_history" },
    "app/api/staff/search/route": { POST: "search_shop" },
    "app/api/staff/labels/route": { GET: "dispatch_queue" },
    "app/api/staff/print/route": { GET: "production_queue" },
    "app/api/staff/orders/[id]/route": { GET: "print_files print_preview" },
    "app/api/gallery/inventory/route": { GET: "photo_inventory" },
    "app/api/invoices/[order]/[id]/route": { GET: "invoices order_documents" },
  },
};
export const protectedSteps = {
  "app/[locale]/auth/actions": {
    sendCodeAction: "email login",
    resendCodeAction: "email login",
    logoutAction: "local session",
    alertsAction: "own email preference",
  },
  "app/[locale]/auth/google-actions": {
    startGoogle: "identity provider",
    finishGoogle: "identity provider",
  },
  "app/api/auth/[...nextauth]/route": {
    GET: "identity provider",
    POST: "identity provider",
  },
  "shop/production": {
    undo: "web-only grace period before a status email",
    sendNow: "web-only grace period before a status email",
  },
  "shop/dispatch-actions": {
    undoDispatchAction: "web-only grace period before a status email",
  },
  "studios/selection-actions": {
    orderPrints: "puts own gallery photos into this browser's cart",
  },
  "app/(delivery)/[locale]/gallery/[id]/unlock": {
    unlockGallery: "the client types the password in their own browser",
  },
  "studios/order-actions": {
    repeatOrder: "puts own earlier prints into this browser's cart",
  },
  "shop/handover-actions": {
    handOverCart: "gives away the cart in this browser",
  },
  "shop/payment-actions": {
    readBank: "starts the regular bank check early",
  },
  "app/[locale]/products/actions": {
    restoreProductAction: "the editor shows what each version changes",
  },
  "shop/cart/sharing": {
    leaveSharedCartAction: "return from a reminder email",
  },
  "app/api/cart-return/route": { POST: "private cart recovery link" },
  "app/api/order-access/route": { POST: "private order recovery link" },
  "app/api/order-timing/route": { POST: "client performance metrics" },
  "app/api/internal/order-mail/route": { POST: "internal email worker" },
  "app/api/webhooks/resend/route": { POST: "provider callback" },
};
